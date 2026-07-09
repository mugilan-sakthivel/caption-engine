#!/usr/bin/env python3
"""Raw-cut refiner: word-timestamp cuts, snapped to REAL speech edges (ffmpeg
silencedetect), with flow joins that keep breathing air, micro/phrase-retake
removal, and a re-transcription verify pass on the assembled audio.

Rules learned from the editor (Mugilan, 2026-07-09):
  - tail: cut ~4 frames after true speech end (never trust transcript tail)
  - lead: start ~2-3 frames before true speech onset
  - flow: close internal gaps > ~10 frames, but KEEP ~0.12s air at the join
    (a butt-join eats the first word - "we can't even listen")
  - retakes: a word/phrase immediately re-said -> cut the first instance
  - demo sections keep their visual pauses (no gap closure), but retakes
    still get cut
"""
import json, re, subprocess, sys, os

HERE = os.path.dirname(os.path.abspath(__file__))
DL = "/Users/mugilansakthivel/Downloads/IMG_%s.MOV"
FPS = 29.97
GAP_MAX = 0.20     # ~6 frames — measured from the editor's finished cuts (p90 gap 0.10-0.12)
LEAD = 0.10        # ~3 frames before speech onset
TAIL = 0.10        # ~3 frames after speech end
JOIN_AIR = 0.04    # editor's joins are near butt-cuts (median 0.04s air); onset accuracy is sacred

# spans the VERIFY pass exposed as surviving retakes (source-time); words inside
# are dropped and the join lands on the retake instead
DROP_SPANS = [
    ("4148", 53.42, 54.66),  # first "adhu muttu illama" attempt (retake follows)
    ("4151", 21.45, 22.30),  # CTA2 trailing "naan ungalukku" (CTA3 re-says it)
]

RANGES = [
    ("4156", 4.9, 12.9, False, "HOOK: IG video tool -> image tool"),
    ("4148", 9.2, 13.4, False, "ANNOUNCE: Meta image AI released"),
    ("4148", 49.2, 58.2, False, "ROLLOUT: WhatsApp/IG/FB"),
    ("4149", 6.4, 9.2, False, "CAPABILITIES: not a normal image AI"),
    ("4149", 12.2, 20.3, False, "CAPABILITIES: code, verify, search"),
    ("4158", 15.4, 41.4, False, "EXAMPLE: FIFA match + demo (flow law applies — no idle)"),
    ("4151", 8.2, 13.3, False, "CTA: share the reel"),
    ("4151", 15.3, 22.3, False, "CTA: comment PHOTO"),
    ("4151", 25.4, 30.2, False, "CTA: directa share panren, bye"),
]

def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stderr

def words_of(clip):
    d = json.load(open(f"{HERE}/audio/{clip}.json"))
    return [{"w": w["text"], "s": w["start"], "e": w["end"]}
            for w in d["words"] if w["type"] == "word"]

def norm(t):
    return re.sub(r"[^\w]", "", t.lower())

# ---- true speech edges per file (ffmpeg silencedetect) --------------------
_silence = {}
def silences(clip):
    if clip in _silence: return _silence[clip]
    raw = sh(f'ffmpeg -v info -i "{DL % clip}" -af silencedetect=noise=-32dB:d=0.12 -f null -')
    ivals, start = [], None
    for m in re.finditer(r"silence_(start|end): ([\d.]+)", raw):
        if m.group(1) == "start": start = float(m.group(2))
        elif start is not None: ivals.append((start, float(m.group(2)))); start = None
    if start is not None: ivals.append((start, 1e9))
    _silence[clip] = ivals
    return ivals

def snap_end(clip, last_word):
    """True speech end: earliest silence that starts after the word began."""
    for s0, s1 in silences(clip):
        if s0 >= last_word["s"] + 0.15 and s0 <= last_word["e"] + 1.2:
            return s0
    return last_word["e"]

def snap_start(clip, first_word):
    """True speech onset: latest silence end at/just before the word starts."""
    best = None
    for s0, s1 in silences(clip):
        if s1 <= first_word["s"] + 0.25 and s1 >= first_word["s"] - 1.2:
            best = s1
    return best if best is not None else first_word["s"]

# ---- cut construction ------------------------------------------------------
def build():
    items, pos, log = [], 0.0, []
    for clip, a, b, demo, why in RANGES:
        ws = [w for w in words_of(clip) if w["s"] >= a - 0.05 and w["e"] <= b + 0.05]
        if not ws: continue
        # retakes: single-word repeat/extension, or repeated 2-3 word phrase
        drop = set()
        toks = [norm(w["w"]) for w in ws]
        for i, w in enumerate(ws):  # verify-pass drop spans
            if any(c == clip and t0 - 0.05 <= w["s"] <= t1 for c, t0, t1 in DROP_SPANS):
                drop.add(i)
        if drop: log.append(f"{clip}: drop-span cut ({len(drop)} words)")
        for i in range(len(ws) - 1):
            wa, wb = toks[i], toks[i + 1]
            if wa and wb and ws[i + 1]["s"] - ws[i]["e"] < 1.5 and \
               (wa == wb or (len(wa) >= 3 and wb.startswith(wa) and len(wb) > len(wa))):
                drop.add(i); log.append(f"{clip}: retake word '{ws[i]['w']}' @{ws[i]['s']:.2f}")
        for n in (3, 2):  # repeated phrases, longest first
            for i in range(len(ws) - 2 * n + 1):
                if any(k in drop for k in range(i, i + n)): continue
                if toks[i:i + n] == toks[i + n:i + 2 * n] and all(toks[i:i + n]):
                    if ws[i + n]["s"] - ws[i + n - 1]["e"] < 3.0:
                        for k in range(i, i + n): drop.add(k)
                        log.append(f"{clip}: retake phrase '{' '.join(w['w'] for w in ws[i:i+n])}' @{ws[i]['s']:.2f}")
        kept = [w for i, w in enumerate(ws) if i not in drop]
        # flow groups: split at real gaps (retake cuts also force a split)
        groups = [[kept[0]]]
        prev_idx = ws.index(kept[0])
        for w in kept[1:]:
            idx = ws.index(w)
            gap = w["s"] - groups[-1][-1]["e"]
            split = (not demo and gap > GAP_MAX) or (idx - prev_idx > 1)
            if split:
                if gap > GAP_MAX: log.append(f"{clip}: closed {gap:.2f}s gap @{groups[-1][-1]['e']:.2f}")
                groups.append([w])
            else:
                groups[-1].append(w)
            prev_idx = idx
        if demo and len(groups) == 1 and False: pass
        first = True
        for g in groups:
            si = snap_start(clip, g[0]) - (LEAD if first else LEAD + JOIN_AIR)
            so = b if (demo and g is groups[-1]) else snap_end(clip, g[-1]) + TAIL
            # never extend the tail into a dropped word (a cut retake)
            oi = ws.index(g[-1])
            if oi + 1 < len(ws) and (oi + 1) in drop:
                so = min(so, ws[oi + 1]["s"] - 0.03)
            si = max(si, 0); so = min(so, b + 1.0)
            if so - si < 0.15: continue
            items.append({"file": DL % clip, "src_in": round(si, 3), "src_out": round(so, 3),
                          "at": round(pos, 3), "why": why if first else "(flow join)"})
            pos += so - si; first = False
    return items, pos, log

# ---- verify: assemble cut audio with ffmpeg, re-transcribe, check ----------
def verify(items):
    parts = []
    for i, e in enumerate(items):
        p = f"{HERE}/audio/_seg{i}.wav"
        sh(f'ffmpeg -y -v error -ss {e["src_in"]} -to {e["src_out"]} -i "{e["file"]}" -vn -ac 1 -ar 16000 "{p}"')
        parts.append(p)
    lst = f"{HERE}/audio/_concat.txt"
    open(lst, "w").write("\n".join(f"file '{p}'" for p in parts))
    out = f"{HERE}/audio/_roughcut.wav"
    sh(f'ffmpeg -y -v error -f concat -safe 0 -i "{lst}" -c copy "{out}"')
    key = re.search(r"ELEVENLABS_API_KEY=(\S+)",
                    open(f"{HERE}/../agent/.env").read()).group(1)
    r = subprocess.run(["curl", "-s", "-X", "POST", "https://api.elevenlabs.io/v1/speech-to-text",
                        "-H", f"xi-api-key: {key}", "-F", "model_id=scribe_v1",
                        "-F", f"file=@{out}", "-F", "timestamps_granularity=word"],
                       capture_output=True, text=True)
    d = json.loads(r.stdout)
    toks = [norm(w["text"]) for w in d.get("words", [])
            if w["type"] == "word" and w["end"] - w["start"] > 0.05]
    dups = [(i, toks[i]) for i in range(len(toks) - 1)
            if toks[i] and toks[i] == toks[i + 1]]
    for n in (2, 3):
        for i in range(len(toks) - 2 * n + 1):
            if toks[i:i + n] == toks[i + n:i + 2 * n] and all(toks[i:i + n]):
                dups.append((i, " ".join(toks[i:i + n])))
    open(f"{HERE}/audio/_verify.json", "w").write(r.stdout)
    # gaps from the WAVEFORM (deterministic), not transcript timings (noisy on
    # Tanglish — trusting them once made autofix cut real speech)
    raw = sh(f'ffmpeg -v info -i "{out}" -af silencedetect=noise=-32dB:d=0.35 -f null -')
    gaps, start = [], None
    total = float(re.search(r"Duration: (\d+):(\d+):([\d.]+)", raw) and
                  sum(x * float(m) for x, m in zip((3600, 60, 1),
                      re.search(r"Duration: (\d+):(\d+):([\d.]+)", raw).groups())) or 0)
    for m in re.finditer(r"silence_(start|end): ([\d.]+)", raw):
        if m.group(1) == "start": start = float(m.group(2))
        elif start is not None:
            end = float(m.group(2))
            if start > 0.2 and end < total - 0.2:  # interior only
                gaps.append((round(start, 2), round(end - start, 2)))
            start = None
    return len(toks), dups, gaps

# ---- auto-fix: map verified gaps back to source and squeeze them out -------
JOIN_RESIDUAL = 0.12   # air left at a repaired join

def autofix_gaps(items, gaps):
    """gaps: [(assembled_time_of_last_word_end, gap_len)] from verify()."""
    fixed = 0
    for T, G in sorted(gaps, reverse=True):  # right-to-left so 'at' stays valid
        if G <= 0.35: continue
        # locate the segment containing T
        for idx, e in enumerate(items):
            seg_len = e["src_out"] - e["src_in"]
            if e["at"] - 0.05 <= T < e["at"] + seg_len + 0.05: break
        else: continue
        J = e["at"] + seg_len                      # this segment's end (join point)
        if T + G > J - 0.15:                        # gap spans the join
            tail_dead = max(0, J - T)
            head_dead = max(0, (T + G) - J)
            e["src_out"] = round(e["src_out"] - max(0, tail_dead - 0.07), 3)
            if idx + 1 < len(items):
                nxt = items[idx + 1]
                nxt["src_in"] = round(nxt["src_in"] + max(0, head_dead - 0.05), 3)
            fixed += 1
        else:                                       # interior gap: split the segment
            srcT = e["src_in"] + (T - e["at"])
            right = dict(e); right["src_in"] = round(srcT + G - 0.05, 3); right["why"] = "(flow join)"
            e["src_out"] = round(srcT + 0.07, 3)
            items.insert(idx + 1, right)
            fixed += 1
    # structural invariant: same-clip segments must move strictly FORWARD in
    # source time — an overlap re-plays audio (an autofix mis-split once did
    # exactly this). Merge any overlapping consecutive pair.
    merged = []
    for e in items:
        if merged and merged[-1]["file"] == e["file"] and e["src_in"] < merged[-1]["src_out"] - 0.02:
            merged[-1]["src_out"] = max(merged[-1]["src_out"], e["src_out"])
        else:
            merged.append(e)
    items = merged
    # re-lay positions
    pos = 0.0
    for e in items:
        e["at"] = round(pos, 3); pos += e["src_out"] - e["src_in"]
    return items, pos, fixed

if __name__ == "__main__":
    items, dur, log = build()
    doc = {"comp": "ROUGH CUT", "w": 1080, "h": 1920, "fps": FPS,
           "dur": round(dur + 0.5, 2), "items": items}
    json.dump(doc, open(f"{HERE}/../engine/rawcut_cuts.json", "w"), indent=1)
    print(f"{len(items)} segments, {dur:.1f}s")
    print("\n".join(log))
    if "--verify" in sys.argv:
        for round_no in range(1, 4):
            n, dups, gaps = verify(items)
            print(f"\nVERIFY round {round_no}: {n} words")
            print("repeated words/phrases still audible:" if dups else "no repeats survive ✓")
            for i, t in dups[:10]: print(f"  dup @word{i}: {t}")
            print(f"idle gaps >0.45s: {len(gaps)}" if gaps else "no idle gaps survive ✓")
            for at, g in gaps[:12]: print(f"  gap {g}s @ {at}s")
            if not gaps: break
            items, dur, fixed = autofix_gaps(items, gaps)
            print(f"autofix: squeezed {fixed} gap(s), now {dur:.1f}s — re-verifying")
        doc["items"] = items; doc["dur"] = round(dur + 0.5, 2)
        json.dump(doc, open(f"{HERE}/../engine/rawcut_cuts.json", "w"), indent=1)
        print(f"\nfinal: {len(items)} segments, {dur:.1f}s")
