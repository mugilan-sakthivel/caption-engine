# The General B-roll Agent — implementation doc (2026-07-20)

## What was built
A general-purpose, real-footage-only b-roll agent that works on ANY talking-head reel from its
transcript, with **zero paid APIs and everything local** (honoring the "local, no paid API for picking"
constraint). It replaces the old hand-tuned pipeline that produced "20%, b-roll exists but doesn't grip."

Root cause the research found (`BROLL-RESEARCH.md`): the old picker was **motion-blind** (Claude/GPT see
frames, not video) and sourcing returned **generic clips**. Fix = a motion-seeing local picker + a
moment-precision sourcing pass + a harsh critic that SKIPS weak beats instead of shipping them.

## The pipeline (files changed/added, all in `rawcut/`)
- **`broll_source.py`** — Brain 2 sourcing. `source_beat(query,dir)`: keyless `yt-dlp ytsearch` (no
  YouTube Data API, no quota) → 360p proxy (`--download-sections`) → **PySceneDetect** shot bounds →
  **OpenCV Farneback optical-flow** motion score (drops near-static for free) → extracts motion-RANKED,
  shot-clean candidate segments + thumbs.
- **`picker_qwen.py`** — Brain 3 "eyes". `describe(clip)` runs **Qwen3-VL-4B (4-bit) via mlx-vlm**
  locally on the M2 Pro (≈5 GB RAM, ~40 s/clip). Genuinely reads motion, on-screen text, subjects.
  Retries on the 4B model's occasional empty-generation; uses flowing prompts (enumerated prompts EOS out).
- **`broll_general.py`** — driver. storyboard.json → source + describe every candidate → candidates.json.
- **Taste (Brain 4)** — Claude reads candidates.json + `BROLL-RULES.md`, picks best segment per beat OR
  **skips** the beat (a missing insert beats a mismatched one). Writes picks.json.
- **`make_picks_reel.py`** — builds a watchable center-card montage of the kept picks.
- Existing `composite_broll.py` reused for headless in-context compositing.

## Decisions & tradeoffs
- **VideoChat3 (the research's #1 model) is a NO-GO on this Mac** (CUDA/flash-attn, no MLX build, weights
  not fully released). Qwen3-VL-4B via MLX is the Mac-native equivalent and works. Verified live.
- **Real-footage only** (Mugilan's call) — the generation leg (Veo/Kling) was dropped; simpler + authentic.
- **Two-stage picker** (Qwen eyes → Claude taste) keeps everything local and free while still "seeing"
  motion. Proven: Qwen flagged a motion-7.3 clip as an actually-static CNNMoney screenshot.

## First full run (WhatsApp, slug `wa_gen`) — honest result
10 beats: **4 KEEP** (beat5 real WhatsApp OTP screen, beat7 Zuckerberg unveiling the $19B deal, beat8
marathon breakaway, beat9 piano-keys focus), **1 WEAK** (beat0), **5 correctly SKIPPED** (beats 1,2,3,4,6).
The critic caught what the old pipeline shipped as "trash": the founders beat returned a baby + LinkedIn
screenshots, "Facebook HQ" returned Google's campus, "coding at night" returned someone pouring soda.
**Rejecting these is the improvement** — the old pipeline forced them in.

Known failure mode of the skips: **"right video, wrong shot"** — motion-rank landed on off-topic filler
inside an on-topic video (e.g. the Brian Acton interview's filler instead of his face). Fix (queued,
task #15): transcript-search INSIDE the candidate to target the exact on-topic segment + tighter queries.

## Deliverables (in ~/Downloads)
- `WhatsApp - general agent PICKS reel.mp4` — 14 s, the 4 strong picks as labeled center-cards.
- `WhatsApp story - b-roll v3 (4 beats upgraded).mp4` — the full 83 s reel with the 4 new picks
  composited in-context onto v1 (opaque cards cover the old b-roll at those beats).
- `broll/auto/wa_gen/PICKS_SHEET.png` — the full keep/skip scorecard with reasons.

## Edge cases handled
- Static-screenshot rejection (optical-flow gate + Qwen "is it moving"); shot-boundary trimming (no clip
  spans an internal cut); empty-generation retries; near-static drop; candidate cap (≤4/beat) so the
  picker scans a shortlist; skip-weak-insert instead of forcing a bad clip.

## How it was tested
Every stage run live: Brain 2 on the stampede beat (returned the real footage, motion 4.6–4.8); Qwen on
Comp-1 clips (read motion/text/subject correctly); full 10-beat WhatsApp run; both deliverables rendered
and frame-verified. AE launched via CLI (Mac now unlocked — earlier lock blocker gone).

## Confidence
- **Pipeline works end-to-end and is a real improvement over the old approach: ~90%.** The keeps are
  genuinely scroll-stopping real footage; the critic correctly rejects misses.
- **"Edits like Mugilan on ANY video with zero touch": ~60%.** Sourcing precision (the "wrong shot"
  problem) is the remaining gap — needs the transcript-search targeting (#15) and the taste-exemplar
  loop before it's hands-off. The clean-base asset is missing for a pixel-perfect WhatsApp render (#16).
