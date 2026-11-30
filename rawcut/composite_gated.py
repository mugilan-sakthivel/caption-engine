#!/usr/bin/env python3
"""Composite GATED picks onto a base video as opaque 9:16 centre-cards (headless, no AE).

  venv/bin/python3 composite_gated.py <slug> <base.mp4> <out.mp4>

Reads broll/auto/<slug>/gated_picks.json:
  [{"beat":N,"t0":..,"t1":..,"hq":"path.mp4","layout":"center-card|hook-split"}, ...]
Each card is a full-frame 1080x1920 black canvas with the clip fit to width and centred, so
it FULLY covers whatever is underneath at that timestamp (lets us overlay onto an existing
render). Skipped beats are simply absent — the base shows through.
"""
import json, os, subprocess, sys
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin"
HERE = os.path.dirname(os.path.abspath(__file__))
W, H = 1080, 1920

slug, base, out = sys.argv[1], sys.argv[2], sys.argv[3]
DIR = f"{HERE}/broll/auto/{slug}"
picks = json.load(open(f"{DIR}/gated_picks.json"))
CARDS = f"{DIR}/gcards"; os.makedirs(CARDS, exist_ok=True)

cards = []
for p in picks:
    hq = p["hq"]
    if not os.path.exists(hq):
        print(f"beat{p['beat']}: MISSING hq {hq}"); continue
    t0, t1 = float(p["t0"]), float(p["t1"]); dur = round(t1 - t0, 2)
    card = f"{CARDS}/card{p['beat']:02d}.mp4"
    vf = f"scale={W}:-2,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30"
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-t", f"{dur}", "-i", hq,
                        "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast",
                        "-pix_fmt", "yuv420p", card], capture_output=True, text=True)
    if os.path.exists(card):
        cards.append((card, t0, t1)); print(f"beat{p['beat']}: card {t0}-{t1}s ({dur}s)")
    else:
        print(f"beat{p['beat']}: card FAILED {r.stderr[-160:]}")

if not cards:
    print("no cards — nothing to composite"); sys.exit(1)

cmd = ["ffmpeg", "-y", "-v", "error", "-i", base]
for c, t0, _ in cards: cmd += ["-itsoffset", f"{t0}", "-i", c]
fc = ""; prev = "0:v"
for i, (c, t0, t1) in enumerate(cards):
    fc += f"[{prev}][{i+1}:v]overlay=enable='between(t,{t0},{t1})'[v{i}];"; prev = f"v{i}"
fc = fc.rstrip(";")
cmd += ["-filter_complex", fc, "-map", f"[{prev}]", "-map", "0:a?",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", out]
print(f"compositing {len(cards)} gated cards onto base ...")
r = subprocess.run(cmd, capture_output=True, text=True)
print("OK ->" if os.path.exists(out) and r.returncode == 0 else "FAILED", out,
      "" if r.returncode == 0 else r.stderr[-300:])
