#!/usr/bin/env python3
"""Headless b-roll compositor — overlays center-card b-roll onto a base talking-head
video with ffmpeg. No After Effects needed (works on a locked Mac).

  venv/bin/python3 composite_broll.py <slug> <base_video> <output_mp4>

Reads broll/auto/<slug>/slots.json + picks.json + slotNN/segment.*.
Each b-roll becomes a full-frame 1080x1920 card (black + clip fit-to-width, centred),
overlaid on the base during [t0,t1] via -itsoffset + overlay enable=between(t,...).
"""
import json, os, subprocess, sys
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
HERE = os.path.dirname(os.path.abspath(__file__))

slug, base, out = sys.argv[1], sys.argv[2], sys.argv[3]
DIR = f"{HERE}/broll/auto/{slug}"
slots = {s["i"]: s for s in json.load(open(f"{DIR}/slots.json"))}
picks = json.load(open(f"{DIR}/picks.json"))
W, H = 1080, 1920
CARDS = f"{DIR}/cards"; os.makedirs(CARDS, exist_ok=True)

def run(c): return subprocess.run(c, capture_output=True, text=True)

cards = []   # (card_path, t0, t1)
for p in picks:
    i = p["slot"]; s = slots[i]
    t0, t1 = float(s["t0"]), float(s["t1"]); dur = round(t1 - t0, 2)
    seg = None
    for ext in ("mp4", "png", "jpg"):
        if os.path.exists(f"{DIR}/slot{i:02d}/segment.{ext}"): seg = f"{DIR}/slot{i:02d}/segment.{ext}"; break
    if not seg: print(f"slot{i}: NO SEGMENT, skip"); continue
    card = f"{CARDS}/card{i:02d}.mp4"
    # fit to width, pad to full frame on black, centred; fixed dur
    vf = f"scale={W}:-2,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30"
    if seg.endswith((".png", ".jpg")):
        run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-t", f"{dur}", "-i", seg,
             "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", card])
    else:
        run(["ffmpeg", "-y", "-v", "error", "-t", f"{dur}", "-i", seg,
             "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", card])
    cards.append((card, t0, t1))
    print(f"slot{i}: card {t0:.1f}-{t1:.1f}s <- {os.path.basename(seg)}")

# build the overlay chain: base + each card (itsoffset t0), enabled during [t0,t1]
cmd = ["ffmpeg", "-y", "-v", "error", "-i", base]
for c, t0, _ in cards: cmd += ["-itsoffset", f"{t0}", "-i", c]
fc = ""; prev = "0:v"
for idx, (c, t0, t1) in enumerate(cards):
    inp = f"{idx+1}:v"; lbl = f"v{idx}"
    fc += f"[{prev}][{inp}]overlay=enable='between(t,{t0},{t1})'[{lbl}];"
    prev = lbl
fc = fc.rstrip(";")
cmd += ["-filter_complex", fc, "-map", f"[{prev}]", "-map", "0:a?",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", out]
print("compositing", len(cards), "b-roll cards onto base ...")
r = run(cmd)
if r.returncode == 0 and os.path.exists(out):
    print("OK ->", out)
else:
    print("FFMPEG ERR:", r.stderr[-500:])
