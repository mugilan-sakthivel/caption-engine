#!/usr/bin/env python3
"""Composite the NEET b-roll onto the talking-head base.

  venv/bin/python3 composite_neet.py <picks.json> <base.mp4> <out.mp4>

picks.json: [{"t0":,"t1":, "src":"file.mp4", "in":sec,"out":sec,
              "layout":"full|card", "crop_top":0.0-0.3, "label":".."}]
- full : vertical curated clip, crop top banner text, scale to COVER 1080x1920 (immersive)
- card : landscape searched clip, fit to width on black (centre-card)
Each insert overlays the base during [t0,t1].
"""
import json, os, subprocess, sys
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin"
W, H = 1080, 1920
picks_path, base, out = sys.argv[1], sys.argv[2], sys.argv[3]
picks = json.load(open(picks_path))
CARDS = os.path.join(os.path.dirname(picks_path), "neet_cards"); os.makedirs(CARDS, exist_ok=True)

cards = []
for i, p in enumerate(picks):
    src = p["src"]
    if not os.path.exists(src):
        print(f"insert {i}: MISSING {src}"); continue
    dur = round(p["t1"] - p["t0"], 2)
    ss, to = p.get("in", 0), p.get("in", 0) + dur
    card = f"{CARDS}/ins{i:02d}.mp4"
    ct = p.get("crop_top", 0.0); cb = p.get("crop_bot", 0.0)
    if p["layout"] == "full":
        # crop top banner + bottom, then COVER the whole 9:16 frame
        vf = (f"crop=iw:ih*(1-{ct}-{cb}):0:ih*{ct},"
              f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps=30")
    else:
        vf = (f"crop=iw:ih*(1-{ct}-{cb}):0:ih*{ct}," if ct or cb else "") + \
             f"scale={W}:-2,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30"
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(ss), "-to", str(to), "-i", src,
                        "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast",
                        "-pix_fmt", "yuv420p", card], capture_output=True, text=True)
    if os.path.exists(card):
        cards.append((card, p["t0"], p["t1"])); print(f"insert {i}: {p['t0']}-{p['t1']}s [{p['layout']}] {p.get('label','')}")
    else:
        print(f"insert {i}: FAILED {r.stderr[-160:]}")

cmd = ["ffmpeg", "-y", "-v", "error", "-i", base]
for c, t0, _ in cards: cmd += ["-itsoffset", str(t0), "-i", c]
fc = ""; prev = "0:v"
for i, (c, t0, t1) in enumerate(cards):
    fc += f"[{prev}][{i+1}:v]overlay=enable='between(t,{t0},{t1})'[v{i}];"; prev = f"v{i}"
fc = fc.rstrip(";")
cmd += ["-filter_complex", fc, "-map", f"[{prev}]", "-map", "0:a?",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", out]
print(f"compositing {len(cards)} inserts onto base ...")
r = subprocess.run(cmd, capture_output=True, text=True)
print("OK ->" if os.path.exists(out) and r.returncode == 0 else "FAILED", out,
      "" if r.returncode == 0 else r.stderr[-300:])
