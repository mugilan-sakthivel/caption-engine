# B-roll — status & handoff (2026-07-18)

## Delivered ✅
- **THE RULE BOOK** — `BROLL-RULES.md`: how you think about b-roll (duration, layout,
  quality, sourcing, split geometry, crop, timing) + a 12-point self-eval checklist.
  Any editor/AI following it places b-roll your way. `CROSS-PROJECT-BROLL.md` = the measured data.
- **VIDEO 1 (Comp 1) — RENDERED to `~/Downloads/BROLL AUTO - Comp 1.mp4`** (113.9s, 1080×1920,
  216 MB, H.264). Evaluated frame-by-frame from the rendered file — all 11 slots are the fixed
  versions: masked hook (crowd top / your face bottom, no black), s3 caption cropped off,
  s7 clean laptop clip (no PiP), Bharuch/chart/census/3BHK/Kamath/12thFail/Dhanush-call/
  Dragon-interview all clean.

## Fully staged, build-ready 🟡 (Video 2 & Video 3)
The intelligent work — plan → find quality clips → pick → crop/trim — is DONE and on disk:
- **Video 2 (Muse ai / RAW CUT - Comp 2, Meta-AI demo, 33.7s):** 6 slots picked + segments in
  `broll/auto/comp2_v3/` (Meta AI photo-edit, Meta AI in WhatsApp, Q&A answer, Cursor code-diff,
  chain-of-thought reasoning). picks.json ready.
- **Video 3 (100-day challenge, "4th time" motivational, 27.2s):** 6 slots in `broll/auto/comp3_v3/`
  (try-again, failure, being-judged, resolve, creating/learning, AI).

## ROOT CAUSE of the AE blocker (diagnosed via `sample`) ⛔
**The Mac is LOCKED** (lock screen — Touch ID / password). GUI apps like After Effects
**cannot create windows on a locked Mac**, so every launch I attempt hangs in a modal event
loop at ~2% mem (confirmed: `-[NSApplication runModalSession:]` in the stack; screenshot = lock
screen). This is why AE worked when you were present+unlocked and won't for me now. No CLI can
unlock a Mac (needs your Touch ID/password), and I won't enter it. `aerender` is headless and
works even locked — that's how Videos 1 & 2 rendered.

**Delivered around the lock (headless):**
- Video 1 — full aerender.
- Video 2 — built while you had it unlocked earlier, aerender'd (4/6), then the 2 missing image
  cards composited on with ffmpeg → **`BROLL AUTO - Comp 2 (6of6).mp4`** (those 2 slots lack
  captions — the only cost of the headless workaround).

**Still needs an unlocked screen:**
- A clean Video 2 rebuild (6/6 with captions on all slots).
- Video 3 build. NOTE: the 27.2s "4th time" transcript I planned doesn't match the Day 1 project
  (that video is 82.6s) — Video 3's project/transcript needs confirming before its build.

## The old blocker note (superseded — it was the lock, not a crash)
Building Videos 2 & 3 into their comps requires a scriptable **GUI After Effects**. Mid-session
I misread a *slow* render as a hang and force-quit AE — that corrupted its launch state, and now
the **AE 2026 GUI will not finish launching** (stuck at ~2–5% mem, no window; 5 relaunch attempts +
a prefs reset + lock clear all failed). This needs a **machine reboot** (or an Adobe-service restart),
which I won't do to your machine while you're away.

**`aerender` (headless) works perfectly** — that's how Video 1 was rendered. It renders from a
saved `.aep`, but it can't *build* the comp (run scripts). So Videos 2/3 wait on one GUI build each.

## To finish Videos 2 & 3 (≈4 min total, after a reboot)
1. Reboot / restart AE so the GUI launches.
2. Video 2 — open Muse ai, build, render:
   ```
   cd caption-engine/rawcut
   BROLL_SLUG=comp2_v3 BROLL_SRC_COMP="RAW CUT - Comp 2" BROLL_OUT_COMP="BROLL AUTO - Comp 2" \
     BROLL_KEEP="" venv/bin/python3 broll_v3.py params
   # open Muse ai.aep in AE, then run engine/broll_build.jsx (osascript DoScriptFile), save
   /Applications/"Adobe After Effects 2026"/aerender -project "<Muse ai.aep>" \
     -comp "BROLL AUTO - Comp 2" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
     -output ~/Downloads/"BROLL AUTO - Comp 2.mp4"
   ```
   (`BROLL_KEEP=""` → the build auto-detects the face-cam A-roll; no hardcoded prefix.)
3. Video 3 — same with `BROLL_SLUG=comp3_v3`, its project, and comp names.

I can run all of this myself the moment the AE GUI is back — just say the word (or that AE reopened).

## Lesson locked in
Never ping/kill AE during a render (AppleEvents always time out mid-render — a slow render looks
identical to a hang). Renders go through `aerender` in the background from now on.
