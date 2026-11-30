#!/usr/bin/env python3
"""Watch the user's curated clips FULLY — every shot, described by Qwen — to build a
complete inventory of what footage we actually have.

  venv/bin/python3 watch_pool.py

Waits for any running Qwen (search sourcing) to finish first so we don't thrash the GPU.
Writes broll/auto/comp1_user/pool/inventory.json : every shot with its description.
"""
import json, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin"
from broll_source import shots, motion_score
from picker_qwen import describe

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = f"{HERE}/broll/auto/comp1_user/pool"
SEGS = f"{DIR}/allsegs"; os.makedirs(SEGS, exist_ok=True)
DL = "/Users/mugilansakthivel/Downloads"

CLIPS = {
    "A_education":   f"{DL}/28d4a3a2b7d5420880ae786b793a7619.MP4",
    "B_women_police": f"{DL}/a5c930eb413a490e9f002d114cbe45d2.MP4",
    "C_democracy":   f"{DL}/d38eddfb42a94a6eb53df9c64324e1e9.MP4",
    "D_cjp":         f"{DL}/cjp protest #cjpprotest #cjp #students #indian.mp4",
    "E_jantar_lathi": f"{DL}/Jantar mantar par lathi charge #jantamantar #cjp.mp4",
    "F_blackday":    f"{DL}/proxy.mp4",
}

def gpu_busy():
    r = subprocess.run(["pgrep", "-f", "mlx_vlm"], capture_output=True, text=True)
    return bool(r.stdout.strip())

# wait for the search sourcing's Qwen to finish
waited = 0
while gpu_busy() and waited < 1800:
    time.sleep(20); waited += 20
print(f"[watch] GPU free after {waited}s — starting full watch")

inv = []
for name, path in CLIPS.items():
    if not os.path.exists(path):
        print(f"!! missing {path}"); continue
    sh = shots(path, dur_lo=1.2, dur_hi=8.0)     # ALL shots, wider window
    print(f"\n=== {name}: {len(sh)} shots ===")
    for j, (a, b) in enumerate(sh):
        seg = f"{SEGS}/{name}_{j:02d}.mp4"
        if not os.path.exists(seg):
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(a), "-to", str(b),
                            "-i", path, "-an", "-c:v", "libx264", "-preset", "veryfast",
                            "-pix_fmt", "yuv420p", seg], capture_output=True)
        if not os.path.exists(seg):
            continue
        m = motion_score(path, a, b)
        d = describe(seg)
        rec = {"clip": name, "shot": j, "start": round(a, 2), "end": round(b, 2),
               "dur": round(b - a, 2), "motion": m, "seg": os.path.abspath(seg),
               "desc": d["text"], "ok": d["ok"]}
        inv.append(rec)
        print(f"  [{a:6.1f}-{b:6.1f}] m={m:<5} {d['text'][:110]}")
        json.dump(inv, open(f"{DIR}/inventory.json", "w"), indent=1)  # save as we go

print(f"\nDONE — {len(inv)} shots watched -> {DIR}/inventory.json")
