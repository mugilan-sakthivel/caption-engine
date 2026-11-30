#!/usr/bin/env python3
# merge raw workflow picks (list of {slot,video,t_in,crop,...}) -> picks.json with t_out
import json, sys
D = "broll/auto/comp1_v3"
defs = {s["i"]: s for s in json.load(open(f"{D}/slots.json"))}
raw = json.load(open(sys.argv[1]))            # raw picks array
out = []
for p in raw:
    s = defs[p["slot"]]
    dur = round(s["t1"] - s["t0"], 2)
    ti = float(p.get("t_in", 0) or 0)
    out.append(dict(slot=p["slot"], video=p["video"], t_in=ti,
                    t_out=round(ti + dur, 2), crop=p.get("crop", "none")))
json.dump(out, open(f"{D}/picks.json", "w"), indent=1)
print(f"wrote {len(out)} picks -> {D}/picks.json")
for p in out: print(f"  slot{p['slot']:2d} {p['video']:14s} {p['t_in']:.1f}-{p['t_out']:.1f}s  crop={p['crop']}")
