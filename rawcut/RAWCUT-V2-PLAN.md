# Raw Cut v2 — getting to ~100% on heavy-retake, rambling footage

Trigger (2026-07-25): the 6-clip AI-overuse video (26 min raw, 739-word single
takes) produced a 236s cut with **6+ audible back-to-back retakes left in** and
took **31.7 minutes** end to end. The engine was tuned on his short reel takes;
long rambling monologues are a different content class. Diagnosis was done on the
DELIVERED comp audio (extracted from AE, re-transcribed via Scribe, repeated
n-grams located) — receipts, not vibes.

## What failed, precisely

1. **The verify loop saw every surviving retake and did nothing.** Dup detection
   was advisory-only (whisper-era mistrust). → FIXED TODAY: with a Scribe verify
   transcript, a >=3-token phrase repeated within 20s now maps back to source
   time and the EARLIER take is cut (`RETAKE CUT` lines), then the cut rebuilds
   and re-verifies. Live-proven on this exact job.
2. **Line-level semantic pass drowns in long transcripts.** One 2,100-word prompt
   asked for "conservative" drops across 26 min of rambling — it caught 8 spans
   and missed paraphrased re-says. Accuracy degrades with prompt size.
3. **Beat spans are too coarse for rambling takes.** A 9-minute monologue gets
   20+ generous story spans; inside each span only deterministic rules clean up.
   Micro-retakes (re-said sentence 2s later, mid-span) slip through exactly there.
4. **No content-type awareness.** Reel pacing constants + reel-tuned prompts were
   applied to a 4-minute long-form explainer.
5. **Ops facts** (from the new metrics): transcribe 11.5 min (serial 30s chunks,
   and duplicate files transcribed twice), story+cut ~9.5 min, captions ~9 min.

## The v2 architecture (ordered by impact/effort)

**A. Verified-retake removal in the verify loop — DONE (today).** The safety net
that guarantees no *identical* re-say ships. Won't catch paraphrases.

**B. Per-clip TAKE SEGMENTATION stage (the structural fix).** New pass between
transcribe and story, one small LLM call PER CLIP (parallelizable):
   - input: one clip's utterances; output: labeled spans
     `{complete_take | false_start | superseded_by:<span> | filler}` with retake
     groups. A 700-word clip is an easy prompt; a 2,100-word six-clip blob is not.
   - The story pass then chooses among CLEAN candidate takes only — its job
     shrinks from "find everything" to "order the best takes".
   - This is also where paraphrased re-says die (same beat, same clip, later
     wins), which n-gram matching can never catch.
   - Receipt per clip: attempts found / kept — feeds the trust UI.

**C. Model + effort where it counts.**
   - Segmentation (B): many small calls — gpt-5.5 as-is is fine, parallel.
   - Story pass: add `reasoning_effort: high` (it's one call, quality-critical).
   - Disagreement insurance for DROPS: run segmentation twice (or second model);
     only drop spans both agree on; disagreements go to the receipt as "verify by
     ear". Conservative where it must be, aggressive where it's certain.
   - A local "small model" is NOT the lever here — the lever is smaller context
     per call + verification, not a different brain.

**D. Context the model deserves.**
   - The script (already supported) — with B, script lines become per-clip
     matching targets; "never recorded cleanly" gets receipt-level precision.
   - Content type: reel (<90s, butt-tight) vs long-form (breath allowed) —
     detect from footage length or ask in the UI; switches pacing constants and
     prompt framing.
   - Few-shot examples IN the prompts from real failures (today's 6 survivors
     are the first entries).

**E. Data collection — DONE (today).** Every job now writes `metrics.json`
   (per-stage seconds, story tokens, footage seconds, cut stats) and the worker
   appends to `data/metrics.jsonl`. Next: when he uploads his own final cut of
   the same footage (captions-only job), auto-run compare_edl → recall/precision
   per job → a growing eval set that scores every prompt/model change against
   his real taste. That harness already exists (trace_edl + compare_edl).

**F. Speed (target: 30-min footage in <12 min).**
   - Duplicate-upload detection — DONE today (byte-identical files skipped).
   - Parallel Scribe chunks (4 concurrent → transcribe 11.5 → ~3 min).
   - Parallel per-clip segmentation calls (B).
   - Captions compose is 9 min for 136 cues — batch the page-design calls.

## Order of work

1. ~~A + E + dupe-skip~~ (shipped today)
2. B (take segmentation) — the big one, ~a day with eval runs
3. D content-type switch + C story effort — hours
4. F parallelization — hours
5. Eval loop on every change (E) — continuous

Definition of "100%" that's actually testable: on any footage, ZERO identical
re-says in the delivery (A guarantees), zero paraphrased re-says that both
segmentation passes agreed on, and every uncertain span declared in receipts —
nothing silent.
