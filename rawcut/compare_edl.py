#!/usr/bin/env python3
"""Compare the machine cut against a traced ground-truth EDL in SOURCE-TIME —
exact interval overlap, no ASR involved.

    venv/bin/python3 compare_edl.py projects/_trace/edl.json ../engine/rawcut_cuts.json
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))

def cid_of(path):
    return re.sub(r"\.[^.]+$", "", os.path.basename(path))

def union(iv):
    out = []
    for s, e in sorted(iv):
        if out and s <= out[-1][1] + 0.05:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return out

def total(u):
    return sum(e - s for s, e in u)

def intersect(a, b):
    out, i, j = [], 0, 0
    while i < len(a) and j < len(b):
        s, e = max(a[i][0], b[j][0]), min(a[i][1], b[j][1])
        if e > s:
            out.append([s, e])
        if a[i][1] < b[j][1]: i += 1
        else: j += 1
    return out

def words(cid, a, b):
    try:
        d = json.load(open(f"{HERE}/audio/{cid}.json"))
    except OSError:
        return ""
    return " ".join(w["text"] for w in d["words"]
                    if w.get("type") == "word" and a <= (w["start"] + w["end"]) / 2 <= b)

if __name__ == "__main__":
    truth = json.load(open(sys.argv[1]))
    mach = json.load(open(sys.argv[2]))["items"]
    t_iv, m_iv = {}, {}
    for e in truth:
        t_iv.setdefault(e["clip"], []).append((e["src_in"], e["src_out"]))
    for e in mach:
        m_iv.setdefault(cid_of(e["file"]), []).append((e["src_in"], e["src_out"]))
    t_u = {c: union(v) for c, v in t_iv.items()}
    m_u = {c: union(v) for c, v in m_iv.items()}
    t_tot = sum(total(u) for u in t_u.values())
    m_tot = sum(total(u) for u in m_u.values())
    ov = sum(total(intersect(t_u[c], m_u[c])) for c in t_u if c in m_u)
    print(f"his cut: {t_tot:.1f}s of source | machine: {m_tot:.1f}s | overlap {ov:.1f}s")
    print(f"=> machine reproduces {ov/t_tot*100:.0f}% of his cut; "
          f"{ov/m_tot*100:.0f}% of the machine cut is material he also kept\n")
    print("clips  his        machine    overlap")
    for c in sorted(set(t_u) | set(m_u)):
        a, b = t_u.get(c, []), m_u.get(c, [])
        print(f"  {c}  {total(a):5.1f}s  {total(b):9.1f}s  {total(intersect(a,b)) if a and b else 0:7.1f}s")
    print("\n--- HE kept, machine missed (>=2s) ---")
    for c, u in t_u.items():
        left = u
        if c in m_u:
            m = m_u[c]
            left = []
            for s, e in u:
                cur = s
                for ms, me in m:
                    if ms > cur and min(e, ms) - cur >= 0.1:
                        left.append([cur, min(e, ms)])
                    cur = max(cur, me)
                    if cur >= e: break
                if cur < e: left.append([cur, e])
        for s, e in left:
            if e - s >= 2:
                print(f"  {c} [{s:.1f}-{e:.1f}] {words(c, s, e)[:100]}")
    print("\n--- machine kept, HE dropped (>=2s) ---")
    for c, u in m_u.items():
        left = u
        if c in t_u:
            t = t_u[c]
            left = []
            for s, e in u:
                cur = s
                for ts, te in t:
                    if ts > cur and min(e, ts) - cur >= 0.1:
                        left.append([cur, min(e, ts)])
                    cur = max(cur, te)
                    if cur >= e: break
                if cur < e: left.append([cur, e])
        for s, e in left:
            if e - s >= 2:
                print(f"  {c} [{s:.1f}-{e:.1f}] {words(c, s, e)[:100]}")
