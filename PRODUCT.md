# Caption Engine — Product Plan

One line: **"Your caption style, on every video, in 2 minutes — as a real After
Effects project."** Editors drop one AEP (or finished video) to teach the system a
style; from then on any raw video comes back captioned in that exact style, still
editable in AE.

Proven in the lab (2026-07-06): two real templates (Akarshana blur-in, Ephaphra
slide-up/invert) recreated on a new video end-to-end — transcribe → compose →
assemble → render → verify — ~3 minutes per video on an M2 Pro.

---

## 1. Where the product runs: desktop-first, cloud later

**The licensing fact that decides this:** After Effects has no official server SKU.
Every "cloud AE rendering" product (Plainly, Templater) operates on named-user
licenses installed on VMs — expensive, contractually delicate, and Windows/mac VM
farms are heavy. Meanwhile **our target user already owns AE and a fast machine.**

- **v1 = a desktop product that drives the user's own After Effects.** Zero Adobe
  licensing risk (their license, their machine), zero render cost for us, full
  effect fidelity, and renders are ~1 min for a short. This is exactly the lab
  setup, packaged.
- **v2 cloud = two lanes, added when teams need it:**
  - *BYO render worker:* an agency installs our worker on one Mac mini with their
    AE license; the web app dispatches jobs to it. Clean licensing (their seat).
  - *Ported templates:* hot templates get auto-ported to an open renderer
    (Remotion/skottie) through the closed-loop pixel-diff process (§2) — those
    render serverless at true cloud scale. Only diff-verified ports ship.

## 2. Closing 80–90% → 100%: make fidelity measurable, not vibes

Today's gap isn't rendering (AE renders its own layers — that part IS 100%). The
gap is **grammar and motion parameters I estimated**. Three fixes, in order:

1. **Learn the grammar from ALL examples, not one.** A real project has 20+ caption
   pages — 20 examples of the designer's decisions. The extractor reads every page
   and derives distributions: words per line, indent pattern, line spacing,
   emphasis frequency, *which kinds* of words get emphasized (nouns? punch words?
   Tamil words?), colors used and when, exact ease/duration/rise on every keyframe.
   Output = a formal **template profile** (JSON) — the single source of truth the
   composer must obey. (The Ephaphra "no big words" mistake becomes impossible:
   the profile would show size variance ≈ 0.)
2. **Closed-loop self-verification.** The original AEP renders its own pages —
   that's free ground truth. The agent re-renders an original page through OUR
   pipeline (same words, same times) and pixel-diffs against the original render
   (SSIM per frame). Differences → parameter corrections → repeat until diff <
   threshold. 100% becomes a number on a dashboard, not an opinion.
3. **Human-in-the-loop where taste lives.** Line breaks and emphasis word choice
   are 95% automatable; the UI makes the last 5% a 20-second review, not a
   re-edit (§4).

## 3. Architecture: AI + harness (productizing what worked in the lab)

The session that built this worked as: **LLM judgment + deterministic harness +
visual verification loop.** The product is that loop, encoded:

```
            ┌────────────── AGENT (Claude Agent SDK) ──────────────┐
            │  plans, composes, diagnoses failures, retries        │
            └──┬─────────┬──────────┬──────────┬─────────┬─────────┘
               ▼         ▼          ▼          ▼         ▼
   transcribe()  extract_template()  compose()  assemble()  verify()
   ffmpeg+Scribe  JSX inspector →    LLM writes  JSX via AE  render →
   word times     template profile   pages JSON  bridge      frames → OCR
                                                 + aerender  + pixel diff
```

- **Harness (deterministic, no AI):** ffmpeg, ElevenLabs Scribe, the AE bridge
  (osascript/ExtendScript RPC + aerender), layout measurement & auto-fit
  (`sourceRectAtTime`), OCR/pixel verification, retry & timeout handling, the AE
  gotcha armor already learned (modal guards, prefs, \r logs, copy-by-name).
- **AI:** transcript → pages in the template's grammar; emphasis/icon selection;
  template profile summarization; and *failure diagnosis* (reads verify frames,
  decides what to fix — what I did by eye this session).
- Every AI decision lands in **editable JSON** (pages.json, template.json) — the
  escape hatch that makes wrong decisions 10-second fixes.

## 4. UI/UX

**User:** editors/creators/agencies producing shorts with a recurring caption
identity. Pain: 30–60 min per video to caption by hand; existing tools (Submagic,
Captions.ai, CapCut) offer *their* fixed templates, can't replicate *yours*, and
export flat video only.

**Shape: a calm desktop app, two screens.**

1. **Style Library** — a wall of style cards. Drop an AEP → card appears with an
   auto-rendered preview loop (sample words in that style), name, font/color chips.
   That's template onboarding: one drag, ~1 minute.
2. **Job screen** — drop a raw video, pick a style card, press Go. Progress reads
   as steps (transcribe → compose → build → render). ~2–3 min later:
   **preview player + pages panel.** Each page = one row: its text with the
   emphasis word highlighted in the template's accent color, timing bar underneath.
   - click a word → toggle emphasis
   - drag a line-break handle → recompose that page
   - drag page edges → retime
   - only touched pages re-render (aerender work-area render = seconds)
3. **Export:** HD MP4 **and the .aep** — the output is a real AE project. That's
   the moat feature: every competitor exports dead pixels; we export something an
   editor can still art-direct.

Tamil→English (and any translation) is a language toggle on the job screen — same
pipeline, LLM translates at the compose step with phrase-anchored timing.

**Later (teams/cloud):** shared style library per workspace, review links, BYO
render worker, per-video or per-seat pricing. Agencies are the first paying
segment — they have style guides, volume, and deadlines.

## 5. v2 direction (decided 2026-07-06 evening): panel-first + semantic design understanding

**Surface: AE panel extension (CEP/UXP) is the primary v1 surface, web is the brain.**
The user flow — upload AEP → learn → pick a comp → choose style → captions built
INTO the open timeline → tweak natively → render with own queue — is a panel, not a
website. A panel also eliminates the AppleEvents fragility (scripts run in-process)
and inherits the user's license/render queue. The web app holds the template
library, serves ASR + LLM composition via API, enables team sharing, and later a
no-AE lane via ported templates.

**Template profile = 4 layers of knowledge (extracted from the WHOLE source project):**
1. *Identity (exact):* fonts, sizes, colors, shadows/glow, blend modes.
2. *Motion (exact):* curves, durations, easing, motion blur, rise distances.
3. *Layout grammar (rules):* anchoring, indents, line spacing, words-per-page
   rhythm — distributions, not literal page copies.
4. *Contextual behavior (the why/where):* classify source segments (talking head /
   b-roll / screen rec) and learn per-context caption behavior — placement moves,
   size changes, hide-on-broll, face avoidance (e.g. Ephaphra's roto face cutout =
   "text layers behind subject when overlapping face"), and emphasis semantics
   (which KINDS of words get accents: emotion, numbers, Tamil, brand).

**Verification = design conformance, not pixel cloning.** New content must obey the
profile: hard checks exact (font/color sampling, animation curve via word-bbox
tracking, OCR word completeness) + soft checks within learned distributions
(placement zones, face-overlap detection, rhythm, emphasis rate). Outliers go to a
vision-judge pass on exactly those frames. "100%" = 100% conformance to the learned
design system.

## 6. Build order

1. **Agent CLI (1 week):** `caption run video.mp4 --style akarshana` — Claude Agent
   SDK wrapping the exact scripts from the lab. Dogfood on Mugilan's own content.
2. **Template profile extractor:** all-pages grammar learning → template.json;
   composer obeys the profile. Re-onboard both existing templates through it.
3. **Closed-loop fidelity:** pixel-diff self-verification against original pages;
   tune until SSIM passes. This is the 100% milestone.
4. **AE panel (UXP/CEP):** Styles tab (learn from AEP → style card) + Caption tab
   (pick comp + style → layers built into the open timeline, pages editable).
5. **Web brain:** template library + ASR/LLM API + team sharing; later the no-AE
   lane (ported templates) and BYO render workers.

## Backlog toward "learns the editor's taste" (state: 2026-07-07 night)

**DONE and verified:** layer-copy fidelity; AI template creator with SSIM gate
(+luma anti-fraud); per-char leading; composition grammar per template (incl.
"never" list, low-confidence marking); speech-coupling law from the original's own
audio; per-run conformance gate with auto-repair (caught its first real taste
violation: casing); ease-on-rekey contract; cost metering; in-place captioning in
the editor's open comp; CEP panel with Learn Style.

**Pending, in build order:**
1. Per-run VISION audit — the conformance gate reads pages data; add a frame-level
   pass (sampled renders → vision model vs profile: placement, collisions, blur
   states) so what ships is judged by pixels, not intent.
2. Precomp-caption support — editors who precompose captions (Blessing Joshua).
   Recursive scan + comp.duplicate-per-instance + replaceSource. Unlocks a large
   class of real templates.
3. Face/subject-aware placement — learn placement RELATIVE to the subject from the
   original (captions-on-chin fix); face detection per video at compose time.
4. Font manifest — Learn Style verifies every referenced font resolves and tells
   the user what to install (the Figtree lesson).
5. Feedback-to-profile button — reviewer marks a page ("too many words", "wrong
   emphasis"), correction is appended to the profile as an amendment; the loop that
   ran through Mugilan's eye all day becomes a product mechanism. THIS is "learns
   the editor's taste" in its final form: taste converges per template with use.
6. Prosody — vocal stress/loudness peaks as emphasis-word signal (the editor
   emphasized what the VOICE emphasized).
7. Sequence-aware composition — page-type ordering patterns (dense/light/punch
   pulse), opener/ender roles, icon-topic pairing from learned mappings.
8. Organic jitter application — hand-placed imperfection ranges instead of
   mechanical exactness.
9. Cost lever at volume — route compose via codex exec (subscription) instead of
   metered API when per-run economics matter.
10. Stress-test preview at Learn Style — auto-compose a probe set (acronyms,
   numerals, long words, extreme page sizes) and render a sample so edge behavior
   and knownGaps are reviewed at onboarding, not discovered in production.

**Cost reality (measured from 2026-07-07):** caption run ≈ $0.05–0.12 (compose +
conformance + repair + ASR); Learn Style ≈ $0.25–0.60 (1–3 creator iterations);
renders local/free. Rates configurable in agent/.env.

## Honest risks

- **AE automation brittleness** — mitigated by the gotcha armor + verify loop, but
  a UI product needs the bridge to be bulletproof; budget real hardening time.
- **Adobe licensing** if we ever host AE ourselves — avoided by desktop-first and
  BYO-worker design; ported-template lane is the true scale path.
- **Style edge cases** (3D text, plugins like Sapphire) — profile extractor must
  detect unsupported features and say so at onboarding, not fail at render.
- **Font availability** on the user's machine — validate at template onboarding
  (the manifest/validator idea from PLAN.md).
