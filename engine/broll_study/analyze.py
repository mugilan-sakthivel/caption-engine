#!/usr/bin/env python3
"""Cross-reference his b-roll inserts with what he's saying — all projects.
Emits the raw evidence per insert + aggregate stats. Feeds BROLL-REPORT.md."""
import json, re, os, statistics

ENG = "/Users/mugilansakthivel/Developer/learning/caption-engine/engine"
AR = re.compile(r"IMG_\d+|\.MOV$|clean speech|\.aif$", re.I)
CAPTION = re.compile(r"caption|subtitle|CE_CAPTIONS", re.I)

PROJECTS = [
    ("video34", f"{ENG}/measure_video34.json", "RAW CUT",
     "/Users/mugilansakthivel/Developer/learning/cutline-data/jobs/27cb75ad6bb7/transcript.json"),
    ("loyola", f"{ENG}/measure_loyola collage.json", "RAW CUT - Comp 1", f"{ENG}/broll_study/loyola_words.json"),
    ("museai", f"{ENG}/measure_Muse ai.json", "RAW CUT - Comp 2", f"{ENG}/broll_study/museai_words.json"),
    ("cursur", f"{ENG}/measure_cursur google update.json", "Comp 1", f"{ENG}/broll_study/cursur_words.json"),
    ("akarshana", f"{ENG}/measure_Akarshana testimonial 02.json", "Akarshana_Caption_Test", f"{ENG}/broll_study/akarshana_words.json"),
]

def load_words(p):
    if not os.path.exists(p): return None
    d = json.load(open(p))
    w = d["words"] if isinstance(d, dict) and "words" in d else d
    return [x for x in w if x.get("text", "").strip()] if isinstance(w, list) else None

def span(words, a, b):
    return " ".join(w["text"] for w in words if w["start"] >= a and w["start"] < b)

all_stats = []
for slug, mpath, compname, wpath in PROJECTS:
    d = json.load(open(mpath))
    comps = [c for c in d["comps"] if c["comp"] == compname] or \
            [c for c in d["comps"] if c.get("dur", 0) > 20 and any(AR.search(str(l.get("src") or "")) for l in c["layers"])]
    if not comps: print(f"!! {slug}: comp not found"); continue
    c = comps[0]
    words = load_words(wpath)
    ins = [l for l in c["layers"]
           if l.get("enabled", True) and l.get("src") and not AR.search(str(l["src"]))
           and not CAPTION.search(str(l["src"])) and not CAPTION.search(str(l["name"]))
           and l["kind"] in ("video", "still", "image", "comp") and 0.3 < l["dur"] < 60]
    print(f"\n{'='*80}\n{slug.upper()} — comp '{c['comp']}' {c['dur']:.0f}s | {len(ins)} inserts | transcript: {'YES' if words else 'NO'}")
    for l in sorted(ins, key=lambda x: x["inP"]):
        scl = (l.get("scl") or [100])[0]; pos = l.get("pos") or [0, 0]
        effw = (l.get("w") or 0) * scl / 100
        row = {"proj": slug, "kind": l["kind"], "dur": l["dur"], "y": pos[1], "effw": effw, "inP": l["inP"]}
        all_stats.append(row)
        print(f"  [{l['kind']:5}] @{l['inP']:6.1f}s dur={l['dur']:5.2f}s effW={effw:5.0f} y={pos[1]:5.0f} src={str(l['src'])[:44]}")
        if words:
            print(f"     says: {span(words, max(0, l['inP']-1.5), l['outP'])[:150]}")
    if words and ins:
        # density: covered fraction of the span between first and last insert
        lo = min(l["inP"] for l in ins); hi = max(l["outP"] for l in ins)
        cov = sum(l["dur"] for l in ins)
        print(f"  -- insert window {lo:.0f}-{hi:.0f}s; covered {cov:.0f}s of {hi-lo:.0f}s ({100*cov/(hi-lo):.0f}%); after {hi:.0f}s: bare")

print(f"\n{'='*80}\nAGGREGATE ({len(all_stats)} inserts across {len(set(r['proj'] for r in all_stats))} projects)")
for kind in ("video", "still", "image", "comp"):
    rows = [r for r in all_stats if r["kind"] == kind or (kind=="still" and r["kind"]=="image")]
    if not rows: continue
    durs = [r["dur"] for r in rows]; ys = [r["y"] for r in rows]; ws = [r["effw"] for r in rows if r["effw"]]
    print(f"  {kind:5}: n={len(rows)} dur med={statistics.median(durs):.1f}s ({min(durs):.1f}-{max(durs):.1f}) "
          f"y med={statistics.median(ys):.0f} ({min(ys):.0f}-{max(ys):.0f}) "
          f"effW med={statistics.median(ws):.0f}" if ws else "")
