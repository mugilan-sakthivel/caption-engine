# Architecture — how it evolved, what broke, what it taught

This project reached its current shape through failures, each of which forced a
structural decision. This document is the honest history: every pivot, the mistake
that caused it, and the rule that came out. Read it before changing the architecture —
most "obvious simplifications" below were tried and died.

---

## Part 1 — The caption engine

### v0 (pre-history): extract the design into JSON, let AI rebuild it. Failed.

The first instinct: scan the AEP, serialize the design (fonts, colors, positions,
keyframes) into a schema, have an LLM regenerate captions from that schema in a
renderer. It failed on real styles — complex lockups (two words in a row + a big serif
word breaking the grid), per-character size runs, animator trees, blend modes. Every
schema was lossy; every rebuild was an approximation of an approximation.

**Learning → the founding rule: never leave the exact representation.** The AEP already
*is* a complete machine-readable description of the design. So the engine copies the
editor's actual layers (`layer.copyToComp()`) and changes only text, timing, and
position. Fonts, fills, glows, shadows, blend modes, animator structures ride along
untouched. The renderer that made the original (After Effects playing the editor's own
layers) renders the new video — identity is correct **by construction**, not by effort.

### v1: hand-built assemblers per style. Worked, didn't scale.

Two styles (a blur-in lockup style, a per-word slide-up style) were reproduced by
hand-written ExtendScript assemblers. Both hit 0.99 SSIM. But every style needed a
human to read the scan and write the assembler — and the style space is effectively
infinite ("we've seen 2 styles out of a trillion").

**Learning:** the scan → assembler translation is itself the automatable skill. The AI
shouldn't fill a fixed template; **the AI should write the template.**

### v2: the AI template factory, gated by pixels.

`create_template.mjs`: scan the AEP → gpt-5.5 writes three artifacts (a style
**profile**, an **assembler.jsx**, and **selftest pages** replaying the original's own
captions) → the harness renders ground truth (the original comp, non-text stripped)
and the recreation, and compares frame-by-frame with SSIM. Pass ≥0.93 → registered.
Fail → the worst-diff frames go back to the model as images and it retries.

Mistakes that shaped the gate:

- **The false-perfect score.** A style with *precomposed* captions produced a black
  ground truth — and SSIM 1.0 (black == black). The system certified an empty template.
  **Learning: a verification gate must prove it measured *something*.** Now a luma
  guard refuses to certify when ground truth is essentially black. Any gate that can
  pass on empty input eventually will.
- **Fonts are invisible to the gate.** A missing font substitutes identically on both
  sides of the diff — SSIM says perfect, the editor instantly feels it ("is it the
  font?"). **Learning: some identity lives outside the pixels you compare.** Font
  presence is a separate check.
- **Wild AEPs break contracts you didn't know you had.** The first template from a
  downloaded AEP failed four different ways: backdrops/scrims weren't captured (the
  style only put text on dark scenes), the video path validated a different pages
  schema than the selftest, the assembler expected the harness to name master layers,
  and new content collided in ways the selftest could never show. Each hole became a
  clause in `engine/TEMPLATE_GUIDE.md` — the creation contract the model must obey.
  **Learning: every failure becomes contract text, so the *next* template can't fail
  that way.** The guide is the accumulated scar tissue.

### v3: taste is per-template law, not global settings.

Early on, composition rules (words per page, casing, emphasis) lived in the harness —
global. The editor's correction: "it depends upon each caption style… not global."

The profile grew into the style's own constitution: composition grammar with
distributions learned from *all* the original's pages, an explicit **"never" list**
(absences are data), **knownGaps** (the profile interrogating itself about what the
source never showed), and **editorAmendments** — review feedback appended as permanent
law ("acronyms stay uppercase", "the stagger is mandatory").

A **conformance gate** audits every composition against its own profile before
assembly, with one repair pass. The repair pass promptly caused a regression:

- **The repair that re-rolled everything.** Asked to fix a color violation on 2 pages,
  the repair re-composed all 14 — destroying pacing the editor liked. **Learning:
  repair must be surgical.** The repair prompt now requires byte-identical pass-through
  of unflagged pages. More generally: *a fixer with global reach converts one bug into
  a quality lottery.*

### v4: motion is data too — and the self-test has a blind spot.

A regenerated template passed SSIM 0.9998 and still animated wrong on new videos:
words finished revealing at the wrong moments, exits fired mid-page. Cause: copied
layers carry the *master's* keyframe offsets; the self-test replays the original's own
page durations, where those offsets happen to coincide. **SSIM can't catch
time-dependent bugs that only appear at new durations.**

Fixes, all mechanical: re-key the reveal animator to each page's timing while
**transplanting the master's exact ease curves** (the "fast at first, slow at last" is
keyframe ease values, not key times); re-anchor exit keyframes relative to the page's
*end*; shift any overflowing text back into frame instead of just warning.

**Learning: identity = pixels, but motion = curves + anchoring, and each needs its own
transfer mechanism and its own gate.**

### v5: measure the footage, don't let the model guess.

Two recurring failures — dark text on a dark shirt, and captions hanging over a
scene cut — were both the model guessing about the video. The harness now measures:
caption-zone luminance per second (ffmpeg signalstats), shot changes (scene detection),
and hands both to the composer *and* the conformance gate with hard laws (contrast ≥60
luma points; pages end at a cut if their words finished before it).

**Learning: measured facts are the harness's job, never the model's.** The same rule
that already governed video dimensions ("the harness stamps `video`") generalized to
every physical fact about the footage.

### v6: caption the *edit*, not the file (comp mode).

The panel originally captioned a selected layer's **source file** — wrong twice over
the moment the editor had cut the footage: it transcribed retakes the viewer never
hears, and timed captions in file-time, not comp-time.

- First fix: render the whole comp (picture+audio) and run the pipeline on that.
  Correct, but slow — a full H.264 render for what is mostly an audio question.
- Second fix (current): **audio-only render** through the open project's render queue
  (an AIFF output module renders in seconds — no frames drawn, no save, no second AE
  process), plus picture signals measured **from the source files via the comp's layer
  map**, remapped into comp time. The editor's own cut seams become exact scene-cut
  data — better than detection.

**Learning: decompose "render the comp" into the signals actually needed; most have a
cheaper exact source than pixels.**

---

## Part 2 — The raw-cut engine

Built in one day of tight iteration: the editor reviewed each pass by ear and gave
frame-level notes; every note became a rule or an invariant, and the cut was re-derived
from scratch each round to prove the fix came from the system.

### Round 1–2: transcript-driven cuts. Right shape, wrong clock.

First version: keep-spans from story analysis, cut at transcript word boundaries with
fixed pads. The editor immediately heard what the transcript couldn't show: dead air
after last words (Scribe's word-end times overshoot), swallowed onsets (start times
drift late), joins that ate the first word.

**Learning: transcripts *find* cuts; they must never *place* them.** Cut points come
from the audio itself.

### Round 3: listen to the waveform — and the gate that read an empty string.

Silence detection (ffmpeg) replaced transcript times for boundary snapping, and a
verify loop appeared: assemble the actual cut audio, re-transcribe, check for surviving
repeats and gaps, auto-fix, converge. It immediately caught retakes invisible to
word-math (a stumble Scribe had merged into one token) — and then two humbling bugs:

- **The blind gate.** A `2>&1` inside a shell helper that captured *stderr* made the
  silence detector return an empty string. The gate reported "no gaps" for three
  rounds on gaps the editor could hear. **Learning: a gate must fail loudly on empty
  input; "no findings" and "didn't look" must be distinguishable.**
- **The overcorrecting fixer.** When gap-fixing trusted the re-transcription's word
  timings, it "fixed" false gaps and **cut real speech** (word counts swung 240→100
  between rounds). **Learning: a self-correcting loop is only as safe as its least
  reliable sensor. Feed fixers deterministic signals only.**

### Round 4: measure the editor instead of asking.

Three of the editor's *finished* cuts were transcribed and profiled: median word gap
0.04–0.06s, p90 ≤0.12s, lead on the first word, at most one deliberate beat per video,
always at a sentence boundary. Every engine constant now derives from measurements —
the same move as learning a caption style from a finished AEP. **Taste is measurable
from finished work; asking produces vaguer data than measuring.**

### Round 5: VAD, drags, fragments — and two invariant-grade bugs.

The dB threshold couldn't hear the difference between silence and breath, and clipped
onsets ("AI" → "i") survived because transcript times drift. Silero **VAD** (a real
speech model) replaced dB detection for placement; an energy-envelope **drag trim**
implemented the editor's "cut a word when it's dragging" (with a guard — it fires only
when it saves >0.35s, after an unguarded version beheaded soft word-endings); a
**fragment rule** handled mid-word self-interruptions ("kond—" / "kondutu…").

Two bugs were serious enough to become permanent structural invariants:

- An autofix mis-split **re-played 1.15 seconds** of audio → *same-clip segments must
  move strictly forward; overlaps merge unconditionally.*
- VAD onset-snapping **walked backwards over a cut stumble** (a stumble and its retake
  share one speech region — no silence between them) → *a segment may never re-enter
  dropped audio, and never starts more than 0.3s before its first word.*

**Learning: when a bug class can silently reintroduce garbage, a rule that prevents it
once is worth less than an invariant that makes it unrepresentable.**

### Round 6: the ASR-hallucination reckoning.

Verification kept lying in both directions on tightly-cut Tanglish audio: full-file
re-transcription invented repeats that didn't exist ("share panni" ×3 — flagged
*consistently across independent runs*), collapsed word counts, and mis-timed
everything. The resolution:

- **Waveform/VAD signals are the gates; text checks are advisory.**
- **The ground-truth probe is a snippet**: re-transcribing 5 seconds around a suspect
  never hallucinated. Cross-run stability is NOT proof — both full runs hallucinated
  the same spot; the snippet is the tiebreaker.
- Breath needed a *second* detector: VAD classifies audible breath as speech, the ear
  calls it a pause — so a dB pass (−30dB / 0.25s) runs after the VAD gate. **The two
  detectors disagree exactly in the band that matters; both are required.**

### The judgment layers: AI where math ends.

Two gpt-5.5 calls per video (~2¢ total): a **story pass** (clip order, last-complete-
take-wins selection) and a **semantic retake pass** (paraphrased superseded takes,
dangling fragments — it matched the editor's ear 6/6 unassisted). Everything else is
deterministic. The residual blind spot is named honestly: silence-free stumble chains,
where transcript and VAD both see one continuous take — an ear or a true
audio-understanding model is needed there.

---

## The meta-learnings (both engines, one philosophy)

1. **Never leave the exact representation.** Copy the artifact (layers, curves, source
   audio); parametrize it; don't compress it into a schema and rebuild.
2. **Verify the result, not the plan.** Render and pixel-diff; assemble and re-listen.
   Every serious bug was caught by interrogating output, none by reviewing intent.
3. **Gates must be unfoolable and loud.** Black-frame SSIM, empty-stderr silence
   detection, hallucinating ASR — each once produced a confident "verified ✓" that was
   false. Guard the gate itself: prove it measured something, distinguish "clean" from
   "blind", and keep a cheap ground-truth probe (worst-diff frame, audio snippet).
4. **Deterministic where possible, AI only for judgment.** Timing, geometry, energy,
   silence: math. Story order, take selection, paraphrase, taste: AI — always emitting
   editable JSON so a wrong call is a 10-second fix.
5. **Feedback becomes law, then the system re-derives the work.** Editor notes turn
   into profile amendments, contract clauses, or invariants — never hand-edits. A
   from-scratch rerun must converge to the corrected result, or the fix isn't real.
   Hand edits die with the video; rules compound.
6. **Measure taste from finished work.** A style profile from one finished AEP; a
   cutting profile from three finished reels. The editor's output is the spec.
7. **Repairs are surgical.** Any fixer — LLM repair pass or gap autofix — touches only
   what was flagged and is bounded by invariants, or it converts one defect into many.
8. **Reruns are free.** Every AI decision is cached as data (`pages.json`,
   `story.json`, drop spans), so re-deriving a video costs $0 and is byte-stable.
   Determinism is what makes iteration with a human reviewer possible at all.
