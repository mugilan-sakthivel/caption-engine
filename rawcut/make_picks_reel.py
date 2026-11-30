#!/usr/bin/env python3
"""Build a watchable 'general-agent picks reel' from the KEEP picks — each HQ clip as a
1080x1920 center-card on black with a caption strip, concatenated. No AE, no clean base.

  venv/bin/python3 make_picks_reel.py <slug> <out.mp4>
Reads broll/auto/<slug>/picks.json (verdict==keep/weak) + broll/auto/<slug>/hq/beatN.mp4
"""
import json, os, subprocess, sys
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin"
HERE = os.path.dirname(os.path.abspath(__file__))
slug, out = sys.argv[1], sys.argv[2]
DIR = f"{HERE}/broll/auto/{slug}"
picks = json.load(open(f"{DIR}/picks.json"))
W, H = 1080, 1920
CARDS = f"{DIR}/reel_cards"; os.makedirs(CARDS, exist_ok=True)
LABELS = {
 0: "BEAT 0  ·  hook: rejection  (WEAK)",
 5: "BEAT 5  ·  WhatsApp signup OTP",
 7: "BEAT 7  ·  Zuckerberg unveils the $19B deal",
 8: "BEAT 8  ·  triumph — ahead of the pack",
 9: "BEAT 9  ·  focus / locking in",
}

def esc(t): return t.replace(":", "\\:").replace("'", "")

cards = []
for p in picks:
    if p["verdict"] not in ("keep", "weak"):
        continue
    b = p["beat"]
    hq = f"{DIR}/hq/beat{b}.mp4"
    if not os.path.exists(hq):
        print(f"beat{b}: no HQ, skip"); continue
    card = f"{CARDS}/card{b}.mp4"
    lab = esc(LABELS.get(b, f"BEAT {b}"))
    vf = (f"scale={W}:-2,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,"
          f"drawbox=y=ih*0.80:color=black@0.55:width=iw:height=120:t=fill,"
          f"drawtext=text='{lab}':fontcolor=white:fontsize=40:x=(w-text_w)/2:y=h*0.82:"
          f"box=0")
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", hq, "-vf", vf,
                        "-an", "-c:v", "libx264", "-preset", "veryfast",
                        "-pix_fmt", "yuv420p", card], capture_output=True, text=True)
    if os.path.exists(card):
        cards.append(card); print(f"beat{b}: card OK")
    else:
        print(f"beat{b}: card ERR {r.stderr[-200:]}")

# concat
lst = f"{CARDS}/list.txt"
open(lst, "w").write("".join(f"file '{c}'\n" for c in cards))
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0",
                "-i", lst, "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                "-pix_fmt", "yuv420p", out], capture_output=True, text=True)
print("REEL ->", out, "(", len(cards), "picks )" if os.path.exists(out) else "FAILED")
