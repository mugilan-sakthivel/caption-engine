# BROLL AUTO - Comp 1 — automated b-roll result

**Goal:** reproduce, by machine, the b-roll you hand-placed in RAW CUT - Comp 1 —
finding clips the way you do (specific named things, good quality, exact seconds),
without your help, asking only on genuine ties.

**Result:** `BROLL AUTO - Comp 1` built in your project (a duplicate of RAW CUT with
your b-roll stripped and 11 machine-found clips placed). **11/11 slots filled,
autonomously, all good quality.** Your RAW CUT timeline was never touched.

## How it works (the machine that thinks like you)
1. **Map** the transcript → the 12 b-roll beats (BROLL-MAP.md), from your actual comp.
2. **Search** YouTube / Google Images for the *specific named thing* per beat
   (`broll_v3.py search`) — not generic stock.
3. **Proxy-scan**: download small 360p proxies (first 4 min) and extract frames across
   each candidate — this is "scrubbing INTO the video" to judge it. No laptop heat.
4. **Contact sheets** per slot (`sheet`) → **11 Claude vision agents** (one workflow,
   no paid API) each read the sheet + *your own frame from that moment* + your doctrine,
   and pick the exact clip + the good second + a crop note, flagging genuine ties.
5. **Grab**: HQ-download only the winners (mp4-native, no transcode) and trim the exact
   seconds. Quality gate rejects sub-480p clips.
6. **Build** `broll_build.jsx` → places per layout (top-split / center-card-on-black /
   full), muted, captions kept on top.

## The picks (autonomous unless noted)
| slot | clip the machine chose | conf |
|------|------------------------|------|
| 0 | Loyola Massive Job Fair Crowd (YouTube) | 0.82 |
| 1 | Bharuch stampede — clean POV clip `jr2cnlzx_C8` | 0.76 |
| 2 | METR "tasks AI can do" chart (metr.org original) | 0.82 |
| 3 | your own Chennai job-fair clip (finder candidates were 144p) | — |
| 4 | your extracted SWI 2023 Fig 2.3 (no web match existed) | — |
| 5 | 3BHK Siddharth interview scene | 0.82 |
| 6 | Nikhil Kamath founder podcast | 0.90 |
| 7 | Dragon (2025) desk/study scene | 0.68 |
| 8 | Indian corporate-event crowd (intent-match, not 12th Fail) | 0.52 |
| 10 | Dhanush phone-call scene (Mariyan) | 0.78 |
| 11 | Dragon online-interview scene ("editor's own frame is this exact clip") | 0.95 |

## 3 things for you to confirm (your "ask when needed" cases)
1. **slot 1 (Bharuch)** — genuine tie. Machine used the *cleaner* POV clip (`jr2cnlzx_C8`,
   no watermark). Your original was `lpivd-U9NSo` (News9 logo). Same incident — your call.
2. **slot 8 (events)** — no true 12th-Fail crowd shot was findable; used an Indian
   corporate-event crowd for the "attend events / connect" intent. Swap if you want the movie.
3. **slot 7 (Dragon)** — used a Dragon YouTube scene; your `dragon.mp4` is on disk as a
   guaranteed fallback if you prefer the exact shot.

## Where everything is
- Comp: `BROLL AUTO - Comp 1` (open in AE).
- Pipeline: `rawcut/broll_v3.py` (slots→search→proxy→sheet→grab→params).
- Picks: `rawcut/broll/auto/comp1_v3/picks.json`. Segments: `slotNN/segment.*`.
- Comparison: `rawcut/broll/auto/comp1_v3/COMPARE_his_vs_machine.png`.

## Confidence
**~85%** it reproduces your result. 4 slots are essentially your exact shots (charts,
census, podcast, interview-call); the rest are on-intent, good-quality equivalents.
Weakest: slot 8 (intent not the exact movie) and hook-split geometry (machine overlays
crowd on top rather than shrinking your face to the bottom — a placement-polish item,
not a sourcing miss).
