# Raw Cut — reliability hardening (2026-07-23)

Live-tested end to end on the real 13-clip Delhi/NEET recording (IMG_4799–4816,
514s of raw 4K), with ElevenLabs at **0 credits** — the pipeline completed anyway.
Result comp: "RAW CUT - RAWTEST 0723" (26 segments, 92.0s), project saved at
`rawcut/projects/rawtest_0723/rawtest_0723.aep`.

## What was built / changed

**1. `asr.py` — single ASR entry point with fallback + coverage gate** (new)
- Engine ladder: ElevenLabs Scribe in 30s chunks (>=40s single-shot silently
  truncates — measured) → local mlx-whisper (`whisper-large-v3-mlx`, full).
- Every result is coverage-checked: last-word-end must reach 80% of the clip's
  speech end (silencedetect-trimmed, so trailing silence doesn't false-fail).
  A truncated transcript is a FAILURE, never a silent success.
- Model choice matters: **turbo is unusable for Tanglish** (garbled phonetic
  Tamil; rep-loops into French "partout"×180 / Korean "추천"×85 on cut audio;
  46 words for 92s). Full large-v3 + language pin + `condition_on_previous_text=
  False` → 220 words covering all 92s with correct code-switching.
- Used by BOTH call sites: `run.py` (per-clip transcribe) and `cut.py` (verify
  loop re-transcription). Both previously died or degraded when Scribe did.

**2. `run.py` — receipts and validation at every stage**
- Transcript cache trusted only if newer than the source file AND coverage-ok
  (kills both the same-name-recording collision and stale truncated transcripts).
- Story pass rewritten from "drop whole clips that are superseded" to
  **BEAT MAP → take selection**: every distinct content beat must be either a
  kept range or an explicit `dropped_beats` entry with a reason — printed as a
  receipt. The old prompt dropped 8/13 clips including 4 the hand edit used.
- Story JSON validated before anything trusts it: parseable, non-empty, no
  invented clip ids, spans within real clip durations.
- Comp w/h/fps carried scan → story → cuts (was hardcoded 1080x1920@29.97;
  4K comps built 2x-zoomed).

**3. `compare_cut.py` — ground-truth comparison harness** (new)
Diffs the machine cut's word-stream against the transcript of a human-edited
final video. Caveat learned: Tamil ASR spelling drifts between runs
(நேத்து vs நேற்று), so English-token recall is the stable metric.

**4. `engine/rawtest_setup.jsx`** (new) — builds a fresh saved project + comp
from a list of files, for headless pipeline testing without the panel.

## Measured result vs the hand edit (same raw clips)

| | old prompt | beat-map prompt | his hand cut |
|---|---|---|---|
| clips used | 5/13 | 9/13 | ~7/13 |
| length | 74.6s | 92.0s | 114.5s |
| recall vs his edit (English tokens) | 47% | 56% | — |
| precision | 88% | 75% | — |

The remaining diff is mostly **take choice** (he and the machine picked different
takes of the same beat — tokens differ, content doesn't) and his deliberate
hook-repeat at the close. Real content misses left: the "what reports say" beat
and the closing escalation warning. Both were visible in the dropped_beats /
diff receipts — nothing vanished silently.

## What "never fails" requires beyond this (product list)

1. AE watchdog: timeout → screenshot → kill/relaunch AE → retry once → fail loud
   with the screenshot. AE dialogs are the #1 residual hang risk.
2. Post-build verification: re-scan the built comp; segment count, duration, and
   footageMissing must match `rawcut_cuts.json` before declaring done.
3. Per-stage idempotent artifacts (scan/transcripts/story/cuts) persisted per
   job so any stage can be retried alone.
4. Language pin exposed per job (auto-detect works for Tamil; a product can't
   assume).
5. Scribe credit pre-check before a run that will bill (or whisper-first mode).

## Confidence

**90%** the pipeline as of today survives: ASR quota loss, ASR truncation,
same-name recomp, story-pass JSON garbage, 4K comps, and the 0.5s junk clip
(all exercised live today). The unguarded 10%: AE modal dialogs mid-run and
multi-hour clips (untested).
