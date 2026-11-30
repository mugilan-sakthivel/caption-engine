#!/usr/bin/env python3
"""The GENERAL b-roll agent — real-footage-only pipeline driver.

Stages (keyless, local, no paid API):
  A. SOURCE + SEE  (this script):
       storyboard.json (beats + queries)  ->  Brain2 source_beat() per beat
       ->  Qwen3-VL describes each candidate segment (motion-aware EYES)
       ->  writes candidates.json  (everything the taste brain needs, as text)
  B. TASTE  (Claude, done by the driving agent reading candidates.json):
       apply BROLL-RULES + Mugilan's exemplars -> pick best segment + exact in/out per beat
       -> picks.json
  C. GRAB + BUILD  (grab HQ, composite headless or AE) -> render.

This file runs Stage A. Run:
  BROLL_SLUG=<slug> venv/bin/python3 broll_general.py source
Reads  broll/auto/<slug>/storyboard.json  ->  writes  broll/auto/<slug>/candidates.json

storyboard.json schema (Brain 1 output): [
  {"i":0,"t0":0.0,"t1":5.0,"what":"...","layout":"hook-split|center-card",
   "must_be_real":true,"queries":["q1","q2"]}, ... ]
"""
import json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from broll_source import source_beat
from picker_qwen import describe
from broll_gated import gate_report   # verify each candidate before it can be added

SLUG = os.environ.get("BROLL_SLUG", "gen_demo")
DIR = f"{HERE}/broll/auto/{SLUG}"


def stage_source():
    sb = json.load(open(f"{DIR}/storyboard.json"))
    out = []
    t0 = time.time()
    for beat in sb:
        i = beat["i"]
        bdir = f"{DIR}/beat{i:02d}"
        os.makedirs(bdir, exist_ok=True)
        dur = round(float(beat["t1"]) - float(beat["t0"]), 2)
        lo = max(1.5, dur - 1.5); hi = dur + 2.0
        print(f"\n=== beat {i}: {beat['what'][:60]} (target {dur}s) ===")
        cands = []
        for q in beat.get("queries", [])[:2]:               # up to 2 queries per beat
            print(f"  query: {q}")
            try:
                got = source_beat(q, f"{bdir}/{_slug(q)}", n_videos=2,
                                  dur_lo=lo, dur_hi=hi, top=3)
            except Exception as e:
                print(f"   source error: {e}"); got = []
            for c in got:
                c["query"] = q
            cands += got
        # cap 4 candidates per beat (EditDuet: a human scans a shortlist), keep highest motion
        cands.sort(key=lambda c: c["motion"], reverse=True)
        cands = cands[:4]
        # Qwen EYES: describe each candidate segment, then run the mechanical GATE STACK
        feeling = beat.get("feeling", beat.get("what", ""))
        seen = []
        for c in cands:
            d = describe(c["seg_path"])
            c["desc"] = d["text"]; c["desc_ok"] = d["ok"]
            try:
                c["gates"] = gate_report(c, feeling, recent_subjects=seen)
                verdict = "PASS" if c["gates"]["mech_pass"] else "fail:" + ",".join(c["gates"]["failed"])
            except Exception as e:
                c["gates"] = {"error": str(e)[:80]}; verdict = "gate-err"
            print(f"   cand {c['video_id']} m={c['motion']} match={c['gates'].get('_match','?')} "
                  f"[{verdict}] {'OK' if d['ok'] else 'EMPTY'}: {d['text'][:60]}")
        out.append({"beat": beat, "candidates": cands})
    json.dump(out, open(f"{DIR}/candidates.json", "w"), indent=1)
    print(f"\nStage A done in {time.time()-t0:.0f}s -> {DIR}/candidates.json "
          f"({sum(len(b['candidates']) for b in out)} candidates over {len(out)} beats)")


def _slug(s):
    return "".join(c if c.isalnum() else "_" for c in s)[:40]


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "source"
    if cmd == "source":
        stage_source()
    else:
        print("commands: source"); sys.exit(1)
