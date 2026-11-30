#!/usr/bin/env python3
"""Diff the machine's raw cut against a ground-truth edit (the editor's own final video).

    venv/bin/python3 compare_cut.py engine/rawcut_cuts.json <ground_truth_transcript.json>

Machine word-stream: words from each source clip's transcript that fall inside the kept
spans, in cut order. Ground truth: the transcript of the human-edited final video.
Reports token-level recall/precision and the block diff (what he kept that we dropped,
what we kept that he dropped).
"""
import json, re, sys, difflib, os

HERE = os.path.dirname(os.path.abspath(__file__))

def norm(t):
    return re.sub(r"[^\w஀-௿]", "", t.lower())

def machine_stream(cuts_path):
    doc = json.load(open(cuts_path))
    toks, meta = [], []
    for e in doc["items"]:
        cid = re.sub(r"\.[^.]+$", "", os.path.basename(e["file"]))
        d = json.load(open(f"{HERE}/audio/{cid}.json"))
        for w in d["words"]:
            if w.get("type") != "word":
                continue
            mid = (w["start"] + w["end"]) / 2
            if e["src_in"] - 0.05 <= mid <= e["src_out"] + 0.05:
                t = norm(w["text"])
                if t:
                    toks.append(t); meta.append((cid, w["start"], w["text"]))
    return toks, meta

def truth_stream(tr_path):
    d = json.load(open(tr_path))
    toks, meta = [], []
    for w in d["words"]:
        if w.get("type") != "word":
            continue
        t = norm(w["text"])
        if t:
            toks.append(t); meta.append(("FINAL", w["start"], w["text"]))
    return toks, meta

if __name__ == "__main__":
    cuts, truth = sys.argv[1], sys.argv[2]
    m_toks, m_meta = machine_stream(cuts)
    t_toks, t_meta = truth_stream(truth)
    sm = difflib.SequenceMatcher(a=t_toks, b=m_toks, autojunk=False)
    match = sum(bl.size for bl in sm.get_matching_blocks())
    print(f"ground truth: {len(t_toks)} words | machine cut: {len(m_toks)} words")
    print(f"matched: {match} tokens | recall vs his edit: {match/len(t_toks)*100:.0f}% "
          f"| precision of machine cut: {match/len(m_toks)*100:.0f}%")
    print("\n--- block diff (>=4 tokens) ---")
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            continue
        if op in ("delete", "replace") and i2 - i1 >= 4:
            seg = " ".join(x[2] for x in t_meta[i1:i2])
            print(f"HE KEPT, we missed  [{t_meta[i1][1]:.0f}s in his video]: {seg[:110]}")
        if op in ("insert", "replace") and j2 - j1 >= 4:
            src = m_meta[j1]
            seg = " ".join(x[2] for x in m_meta[j1:j2])
            print(f"WE KEPT, he dropped [{src[0]} @{src[1]:.0f}s]: {seg[:110]}")
