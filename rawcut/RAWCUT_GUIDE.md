# Raw Cut — the doctrine

Everything this engine knows was learned in one iterative session (2026-07-09) with a
real editor reviewing every pass by ear and giving frame-level notes. This file is the
record: the rules, why each exists (the failure that created it), and the verification
laws. When the engine misjudges something new, the fix belongs here — as a rule or an
invariant, never as a hand-edit to one video.

## What a raw cut is

Raw talking-head footage contains four kinds of garbage: **dead air** (pauses, camera
on/off tails), **retakes** (the same line said until it lands — exact, paraphrased, or
interrupted mid-word), **false starts** (a sentence abandoned and restarted), and
**drags** (a vowel held too long by accident). A raw cut is the keep-list that survives
all four, ordered by the story, joined so tightly the result feels like one continuous
take. Captions, b-roll, and grading come after; the raw cut is the skeleton.

## The editor's measured profile

Don't ask an editor to describe their taste — **measure their finished work**. From
three finished cuts (100-day-challenge videos 23/25/26):

- median gap between words: **0.04–0.06s** (joins are near butt-cuts)
- p90 gap ≤ **0.12s**; nothing mid-sentence above ~0.34s
- the video starts **on** the first word (lead 0.02–0.10s)
- at most **one deliberate beat** per video (0.7–1.5s), always at a sentence boundary

Engine constants derived from this: `GAP_MAX 0.20 · LEAD 0.07 · TAIL 0.10 ·
JOIN_AIR 0.04 · DRAG_PCT 0.12 · VAD_GAP 0.28` plus a dB breath gate at 0.25s.

## The signal stack (cut.py)

Ordered from cheap/deterministic to expensive/judgment:

1. **VAD speech map** (Silero, onnx) — real speech regions at ~10ms precision. Replaced
   dB `silencedetect` after breath/room tone above −32dB hid a 1.25s gap from the gate.
   Every lead/tail snaps to VAD edges, never to transcript times.
2. **Word-timestamp flow cuts** — split kept spans at gaps > `GAP_MAX`, join back-to-back
   with `JOIN_AIR`. Transcript gaps *find* the cut; VAD *places* it.
3. **Drag trim** — a trailing word's energy envelope (10ms RMS) is cut where it decays to
   12% of its peak, **only if that saves > 0.35s**. The guard exists because 22% with no
   minimum beheaded soft word-endings ("-jitrukkanga"). Kills "pananum naaaa" and long
   "bye…" tails without touching normal words.
4. **Fragment-retake rule** — if a segment's last word is a prefix of what starts the
   next ("kond—" / "kondutu…", "verif—" / "verify…", "yenaiya" / "yenoda…"), trim the
   fragment. The speaker interrupted themselves mid-word; the retake wins.
5. **Exact-repeat rules** — adjacent duplicate words/2-3-grams within a take: cut the
   first instance.
6. **Semantic retake pass (gpt-5.5, ~1¢)** — the only AI stage inside the engine. Finds
   *paraphrased* superseded takes ("and idhuthan andha searching capability" superseded
   by "so adhuthan indha image oda searching capability…") and dangling fragments that
   no string rule can see. Matched the editor's ear 6/6 on its first unassisted video.
7. **Story pass (gpt-5.5, run.py)** — clip order + take selection from utterances:
   hook → content → example → CTA, last complete take wins, generous spans (downstream
   rules trim). This is where residual judgment differences with the editor live — the
   markers make review a 5-second check.

## The verify loop

Assemble the cut audio (ffmpeg concat of the exact segments) and interrogate the
*result*, not the plan:

- **VAD gaps** > 0.28s anywhere → autofix squeezes them (maps each gap back to source,
  trims tail-dead and head-dead precisely, splits interior gaps).
- **Onset integrity** — speech must be active or starting within 0.30s after every join
  (VAD-based).
- **Breath squeeze** — after VAD passes, a dB pass (−30dB, 0.25s) catches audible-breath
  pauses that VAD classifies as speech but an ear hears as slowness. Both detectors are
  needed; they disagree in exactly the band that matters.
- Loop until a pass finds nothing, max ~5 rounds. Typical convergence: 2–3.

### Structural invariants (each one caught a real bug)

- **Same-clip segments move strictly forward** — an autofix mis-split once re-played
  1.15 seconds of audio. Overlapping consecutive segments are merged, always.
- **A segment may never re-enter dropped audio** — VAD onset-snapping walked *backwards*
  over a cut stumble because stumble and retake share one speech region (no silence
  between them). Bounds: never start more than 0.30s before the first word; never cross
  a dropped word's end.
- **Autofix respects drop spans** — a squeeze can trim into, but never through, a cut.

## Verification laws (hard-won, general)

- **ASR hallucinates on tightly-cut speech.** Full-file re-transcription of a dense cut
  invents repeats ("share panni" ×3 that did not exist) and drops half the word count
  between identical runs. Text-based checks are advisory only; **waveform/VAD signals
  are the gates.** This cost three "verified clean" claims that weren't.
- **The ground-truth probe is a snippet.** Re-transcribing 5 seconds around a suspect
  point does not hallucinate. Stable-across-runs is NOT proof (both full runs
  hallucinated the same spot); the snippet is the tiebreaker.
- **Never trust transcript word times for cut points.** Scribe drifts on Tanglish by
  enough to swallow onsets ("AI" → "i") and pad tails by a second.
- **A gate that can silently read an empty string will pass blind.** A `2>&1` inside a
  helper that captures stderr made silencedetect return nothing for three rounds — the
  gate reported "no gaps" on gaps the editor could hear. Gates must fail loudly when
  their input is empty.
- **Editor notes are rules, not patches.** Every frame-level complaint in the session
  became either an engine invariant or a data drop-span, and the video was re-derived
  from scratch — so the fix provably comes from the system, and the next video inherits
  it. Hand edits die with the video; rules compound.

## Learned from the editor's own pass (2026-07-17, Comp 1)

The editor hand-finished an engine cut (5 min of edits, 42→38 segments, 123→116s); the
diff between his layers and `rawcut_cuts.json` was measured segment by segment:

- **Timing was already right**: his final audio has ZERO pauses ≥0.25s — the measured
  profile and the breath-squeeze threshold match his ear exactly. Every edit he made
  was CONTENT, not timing.
- **Slivers are junk** (6/6 deleted): he deleted every kept segment under 0.5s and kept
  nothing under 0.54s. → Rule: segments <0.50s are dropped at build; segments <1.2s
  with ≤2 words get a `CHECK sliver:` marker so the editor's eye lands on them.
- **Trailing wrap-up clauses get cut**: he removed complete restating sentence tails
  ("...ரொம்ப helpful இருக்கும்" after the tip was already made). → semantic pass prompt
  now asks for redundant wrap-up tails, not just retakes.
- Minor: on 3/38 heads he extended lead air 0.2–1.2s — watch, not yet a rule.

Method (repeatable): scan the edited RAW CUT comp → diff layer edges vs
`rawcut_cuts.json` in source time → words-in-removed-spans via the cached transcript →
assemble his segment audio and silencedetect it. `projects/<slug>/edit_diff.json` holds
the raw diff.

## Known blind spot

**Silence-free stumble chains**: when the flub and its retake share one breath (no gap,
no repeated token — Scribe merges them into one utterance), transcript and VAD are both
blind. The editor's ear or a true audio-understanding model (not transcription) is
needed. This is the residual few percent; everything else is machine-caught.

## Architecture / files

```
rawcut/run.py        driver: scan comp (AE) → transcribe → story pass → cut.py → build
rawcut/cut.py        the engine: signals 1–6, verify loop, invariants
rawcut/projects/<slug>/story.json      per-comp story plan (delete to re-plan)
rawcut/projects/<slug>/semantic_drops.json   cached AI retake spans (editable)
engine/rawcut_scan.jsx   dump comp layers + sources
engine/rawcut_build.jsx  build "RAW CUT - <comp>": trimmed layers, labeled markers
rawcut/venv/         numpy silero-vad onnxruntime torch torchaudio
```

Panel button: **✂️ RAW CUT this comp** → `venv/bin/python3 run.py "<comp>"`.
Nondestructive: originals untouched, every cut point is a draggable layer edge, every
seam carries a marker saying what was cut and why. Cost ≈ 3–6¢ per video (Scribe +
two gpt-5.5 calls); everything else is local and free.

## Next (agreed, not built)

- Punch-in alternation (100% → ~108% zoom per join) to hide jump cuts visually.
- Raw cut → caption chaining as one panel flow.
- Named editor profiles (the measured-tightness constants as selectable styles).
- Intra-word drag compression for mid-sentence drags (current drag trim fires at joins).
