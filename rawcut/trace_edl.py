#!/usr/bin/env python3
"""Recover the implicit EDL of a finished cut by audio-fingerprinting it against
the source clips — no ASR, sample-level truth.

    venv/bin/python3 trace_edl.py "<final_cut.mp4>" IMG_4799 IMG_4800 ...

For each window of the cut we find the (clip, source-offset) with the highest
normalized cross-correlation, then merge consistent runs into segments.
Writes projects/_trace/edl.json: [{clip, src_in, src_out, at, score}].
"""
import json, os, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
SR = 16000
WIN = 1.0        # seconds per probe window
HOP = 0.5        # seconds between probes
SCORE_MIN = 0.45 # NCC below this = no confident match (music/silence/transition)

def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1",
                          "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()

def main(cut_path, clip_ids):
    cut = load(cut_path)
    print(f"cut: {len(cut)/SR:.1f}s")
    clips = {}
    for cid in clip_ids:
        p = f"{HERE}/audio/{cid}.wav"
        if not os.path.exists(p):
            src = f"/Users/mugilansakthivel/Downloads/{cid}.MOV"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", src, "-vn", "-ac", "1",
                            "-ar", str(SR), p], capture_output=True)
        s = load(p)
        if len(s) < SR // 2:  # sub-0.5s clip can't be matched at this window size
            continue
        n = 1 << int(np.ceil(np.log2(len(s) + SR * 2)))
        clips[cid] = {"sig": s, "fft": np.fft.rfft(s, n), "n": n,
                      "cum2": np.concatenate([[0.0], np.cumsum(s.astype(np.float64) ** 2)])}
        print(f"  {cid}: {len(s)/SR:.1f}s loaded")

    w_len = int(WIN * SR)
    hops = np.arange(0, len(cut) - w_len, int(HOP * SR))
    matches = []
    for hi, h in enumerate(hops):
        w = cut[h:h + w_len]
        wn = float(np.sqrt(np.sum(w.astype(np.float64) ** 2)))
        if wn < 1e-3:
            matches.append(None); continue
        wf_cache = {}
        best = (0.0, None, 0)
        for cid, C in clips.items():
            if C["n"] not in wf_cache:
                wf_cache[C["n"]] = np.fft.rfft(w[::-1], C["n"])
            corr = np.fft.irfft(C["fft"] * wf_cache[C["n"]], C["n"])[w_len - 1:len(C["sig"])]
            if not len(corr):
                continue
            e = C["cum2"][w_len:len(C["sig"]) + 1] - C["cum2"][:len(C["sig"]) + 1 - w_len]
            ncc = corr / (wn * np.sqrt(np.maximum(e, 1e-9)))
            k = int(np.argmax(ncc))
            if ncc[k] > best[0]:
                best = (float(ncc[k]), cid, k / SR)
        matches.append(best if best[0] >= SCORE_MIN else None)
        if hi % 40 == 0:
            print(f"  probe {hi}/{len(hops)}", file=sys.stderr)

    # merge runs: same clip and (src_pos - cut_pos) stable within 80ms
    segs = []
    for i, m in enumerate(matches):
        t = i * HOP
        if m is None:
            continue
        sc, cid, sp = m
        off = sp - t
        if segs and segs[-1]["clip"] == cid and abs(off - segs[-1]["off"]) < 0.08:
            segs[-1]["src_out"] = sp + WIN
            segs[-1]["scores"].append(sc)
        else:
            segs.append({"clip": cid, "src_in": sp, "src_out": sp + WIN,
                         "at": t, "off": off, "scores": [sc]})
    edl = [{"clip": s["clip"], "src_in": round(s["src_in"], 2),
            "src_out": round(s["src_out"], 2), "at": round(s["at"], 2),
            "score": round(float(np.mean(s["scores"])), 3)}
           for s in segs if s["src_out"] - s["src_in"] >= 0.8]
    os.makedirs(f"{HERE}/projects/_trace", exist_ok=True)
    json.dump(edl, open(f"{HERE}/projects/_trace/edl.json", "w"), indent=1)
    tot = sum(e["src_out"] - e["src_in"] for e in edl)
    print(f"\nEDL: {len(edl)} segments, {tot:.1f}s traced of {len(cut)/SR:.1f}s cut")
    for e in edl:
        print(f'  @{e["at"]:>6.1f}  {e["clip"]} [{e["src_in"]:>6.1f}-{e["src_out"]:>6.1f}]  ncc={e["score"]}')

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
