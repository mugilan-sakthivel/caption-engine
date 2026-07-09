#!/usr/bin/env python3
"""Raw-cut engine v6 — "not better, great".

Signal stack (all local/deterministic unless marked AI):
  1. VAD speech map (Silero) — real speech regions, not dB thresholds
  2. word-timestamp flow cuts at the editor's measured tightness
  3. drag trim — trailing vowels cut at 22% of peak energy at joins
  4. fragment-retake trim — a tail word re-said at the next head gets cut
  5. semantic retake pass (AI, gpt-5.5) — paraphrased/superseded takes dropped
  6. verify loop — assemble audio, re-transcribe, check: repeats, VAD gaps,
     boundary-word integrity; autofix and converge. Forward-only invariant.

Editor profile (measured from Mugilan's finished cuts, 2026-07-09):
  median join air ~0.04-0.06s · p90 gap 0.10-0.12s · lead ≈ on first word ·
  at most one deliberate sentence-boundary beat per video.
"""
import json, re, subprocess, sys, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
STORY_PATH = os.environ.get("RAWCUT_STORY", f"{HERE}/story.json")
STORY = json.load(open(STORY_PATH))
FPS = 29.97
GAP_MAX = 0.20      # close internal silences beyond ~6 frames
LEAD = 0.07         # ~2 frames before VAD speech onset
TAIL = 0.10         # ~3 frames after VAD speech end
JOIN_AIR = 0.04     # near butt-cuts, like the editor's own joins
DRAG_PCT = 0.22     # cut a trailing word once its energy decays to 22% of peak
VAD_GAP = 0.28      # verify: non-speech longer than this = violation (editor rhythm)

# story order + take selection (the AI-judgment layer; spans in source seconds)
RANGES = [tuple(r) for r in STORY["ranges"]]
FILES = STORY["files"]
COMP_NAME = STORY.get("comp", "ROUGH CUT")
CACHE = STORY.get("cache", "semantic_drops.json")
CLIPS = sorted({c for c, *_ in RANGES})
def src_file(clip): return FILES[clip]

def sh(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    return r.stderr + r.stdout

def words_of(clip):
    d = json.load(open(f"{HERE}/audio/{clip}.json"))
    return [{"w": w["text"], "s": w["start"], "e": w["end"]}
            for w in d["words"] if w["type"] == "word"]

def norm(t): return re.sub(r"[^\w]", "", t.lower())

# ---- 1. VAD speech map ------------------------------------------------------
from silero_vad import load_silero_vad, get_speech_timestamps
import torch
def read_audio(path, sampling_rate=16000):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar",
                          str(sampling_rate), "-f", "s16le", "-"], capture_output=True).stdout
    return torch.from_numpy(np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0)
_vad_model = load_silero_vad(onnx=True)
_speech = {}
def wav_path(clip):
    p = f"{HERE}/audio/{clip}.wav"
    if not os.path.exists(p):
        sh(f'ffmpeg -y -v error -i "{src_file(clip)}" -vn -ac 1 -ar 16000 "{p}"')
    return p

def speech_map(clip):
    if clip in _speech: return _speech[clip]
    audio = read_audio(wav_path(clip), sampling_rate=16000)
    ts = get_speech_timestamps(audio, _vad_model, sampling_rate=16000,
                               threshold=0.5, min_silence_duration_ms=120,
                               speech_pad_ms=30, return_seconds=True)
    _speech[clip] = [(t["start"], t["end"]) for t in ts]
    return _speech[clip]

def vad_onset(clip, t):
    """Start of the speech region containing/nearest-after t (bounded)."""
    for s, e in speech_map(clip):
        if s <= t <= e: return s
        if s > t and s - t < 1.0: return s
    return t

def vad_end(clip, t):
    """End of the speech region containing/nearest-before t (bounded)."""
    best = t
    for s, e in speech_map(clip):
        if s <= t <= e: return e
        if e < t and t - e < 1.0: best = e
    return best

# ---- 3. drag trim (energy envelope) ----------------------------------------
_pcm = {}
def pcm(clip):
    if clip not in _pcm:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", wav_path(clip),
                              "-f", "s16le", "-"], capture_output=True).stdout
        _pcm[clip] = np.frombuffer(raw, np.int16).astype(np.float32)
    return _pcm[clip]

def drag_trim(clip, word_start, speech_end):
    """Return the time where the trailing word has decayed to DRAG_PCT of its
    peak — the cut point that kills a dragging vowel without eating the word."""
    a, b = int(word_start * 16000), int(speech_end * 16000)
    x = pcm(clip)[a:b]
    if len(x) < 1600: return speech_end
    win = 160  # 10ms
    rms = np.sqrt(np.convolve(x ** 2, np.ones(win) / win, "same") + 1e-9)
    peak = rms.max()
    idx = np.where(rms >= DRAG_PCT * peak)[0]
    if not len(idx): return speech_end
    t = word_start + idx[-1] / 16000 + 0.08
    t = min(max(t, word_start + 0.15), speech_end)
    # only trim REAL drags: if it saves less than 0.35s it's a normal word — keep it whole
    return t if speech_end - t > 0.35 else speech_end

# ---- 5. semantic retake pass (gpt-5.5) --------------------------------------
def semantic_retakes():
    cache = os.path.join(os.path.dirname(STORY_PATH), CACHE)
    if os.path.exists(cache): return json.load(open(cache))
    key = re.search(r"OPENAI_API_KEY=(\S+)", open(f"{HERE}/../agent/.env").read()).group(1)
    lines = []
    for clip, a, b, why in RANGES:
        for w in words_of(clip):
            if a - 0.05 <= w["s"] <= b: lines.append(f"{clip} {w['s']:.2f}-{w['e']:.2f} {w['w']}")
    prompt = ("You are a video editor's retake detector. Below are word-level transcript lines "
              "(clip id, start-end seconds, word) from a Tamil-English reel, already in story order. "
              "Find SUPERSEDED TAKES: a phrase/sentence attempt that is re-said later (exactly or "
              "paraphrased, e.g. 'and idhuthan andha searching capability' superseded by 'so adhuthan "
              "indha image oda searching capability...'). Keep the LAST complete take; mark earlier "
              "attempts for deletion. Also mark dangling incomplete fragments. Output ONLY JSON: "
              '[{"clip":"4158","start":23.2,"end":26.6,"reason":"..."}] — spans to DELETE, '
              "conservative (only clear retakes).\n\n" + "\n".join(lines))
    body = json.dumps({"model": "gpt-5.5", "messages": [{"role": "user", "content": prompt}]})
    r = subprocess.run(["curl", "-s", "https://api.openai.com/v1/chat/completions",
                        "-H", f"Authorization: Bearer {key}", "-H", "Content-Type: application/json",
                        "-d", body], capture_output=True, text=True)
    txt = json.loads(r.stdout)["choices"][0]["message"]["content"]
    txt = re.sub(r"^```(json)?|```$", "", txt.strip(), flags=re.M).strip()
    drops = json.loads(txt)
    json.dump(drops, open(cache, "w"), indent=1)
    return drops

# ---- cut construction -------------------------------------------------------
def build(extra_drops):
    items, pos, log = [], 0.0, []
    for clip, a, b, why in RANGES:
        ws = [w for w in words_of(clip) if a - 0.05 <= w["s"] <= b + 0.05]
        if not ws: continue
        toks = [norm(w["w"]) for w in ws]
        drop = set()
        for i, w in enumerate(ws):
            for d in extra_drops:
                if d["clip"] == clip and d["start"] - 0.05 <= w["s"] <= d["end"]:
                    drop.add(i)
        for i in range(len(ws) - 1):  # word repeat / extension stumbles
            wa, wb = toks[i], toks[i + 1]
            if wa and wb and ws[i + 1]["s"] - ws[i]["e"] < 1.5 and \
               (wa == wb or (len(wa) >= 3 and wb.startswith(wa) and len(wb) > len(wa))):
                drop.add(i); log.append(f"{clip}: word retake '{ws[i]['w']}' @{ws[i]['s']:.2f}")
        for n in (3, 2):  # repeated phrases
            for i in range(len(ws) - 2 * n + 1):
                if any(k in drop for k in range(i, i + n)): continue
                if toks[i:i + n] == toks[i + n:i + 2 * n] and all(toks[i:i + n]) and \
                   ws[i + n]["s"] - ws[i + n - 1]["e"] < 3.0:
                    for k in range(i, i + n): drop.add(k)
                    log.append(f"{clip}: phrase retake '{' '.join(w['w'] for w in ws[i:i+n])}' @{ws[i]['s']:.2f}")
        kept = [(i, w) for i, w in enumerate(ws) if i not in drop]
        if not kept: continue
        groups, prev_i = [[kept[0]]], kept[0][0]
        for i, w in kept[1:]:
            gap = w["s"] - groups[-1][-1][1]["e"]
            if gap > GAP_MAX or i - prev_i > 1:
                if gap > GAP_MAX: log.append(f"{clip}: closed {gap:.2f}s gap @{groups[-1][-1][1]['e']:.2f}")
                groups.append([(i, w)])
            else:
                groups[-1].append((i, w))
            prev_i = i
        first = True
        for g in groups:
            w0, wN = g[0][1], g[-1][1]
            si = vad_onset(clip, w0["s"]) - (LEAD if first else LEAD + JOIN_AIR)
            # never walk back over a dropped word or more than 0.30s before the
            # first word — VAD regions span stumble+retake with no silence between
            oi0 = g[0][0]
            if oi0 - 1 >= 0 and (oi0 - 1) in drop:
                si = max(si, ws[oi0 - 1]["e"] + 0.02)
            si = max(si, w0["s"] - 0.30)
            se = vad_end(clip, wN["s"])
            so = drag_trim(clip, wN["s"], se) + TAIL
            oi = g[-1][0]
            if oi + 1 < len(ws) and (oi + 1) in drop:      # never bleed into a cut retake
                so = min(so, ws[oi + 1]["s"] - 0.03)
            # 4. fragment-retake: tail word is a prefix of what follows the cut
            si, so = max(si, 0), min(so, b + 1.0)
            if so - si < 0.15: continue
            items.append({"file": src_file(clip), "clip": clip, "src_in": round(si, 3),
                          "src_out": round(so, 3), "at": round(pos, 3),
                          "why": why if first else "(flow join)",
                          "w0": norm(w0["w"]), "wN": norm(wN["w"])})
            pos += so - si; first = False
    # fragment-retake across consecutive items
    for k in range(len(items) - 1):
        a_, b_ = items[k], items[k + 1]
        if a_["wN"] and b_["w0"] and a_["wN"] != b_["w0"] and \
           (b_["w0"].startswith(a_["wN"]) and len(a_["wN"]) >= 3):
            ws = words_of(a_["clip"])
            frag = [w for w in ws if norm(w["w"]) == a_["wN"] and w["e"] <= a_["src_out"] + 0.1]
            if frag:
                a_["src_out"] = round(max(a_["src_in"] + 0.15, frag[-1]["s"] - 0.03), 3)
    pos = 0.0
    for e in items: e["at"] = round(pos, 3); pos += e["src_out"] - e["src_in"]
    return items, pos, log

# ---- 6. verify loop ---------------------------------------------------------
def assemble(items):
    parts = []
    for i, e in enumerate(items):
        p = f"{HERE}/audio/_seg{i}.wav"
        sh(f'ffmpeg -y -v error -ss {e["src_in"]} -to {e["src_out"]} -i "{e["file"]}" -vn -ac 1 -ar 16000 "{p}"')
        parts.append(p)
    open(f"{HERE}/audio/_concat.txt", "w").write("\n".join(f"file '{p}'" for p in parts))
    out = f"{HERE}/audio/_roughcut.wav"
    sh(f'ffmpeg -y -v error -f concat -safe 0 -i "{HERE}/audio/_concat.txt" -c copy "{out}"')
    return out

def verify(items):
    out = assemble(items)
    key = re.search(r"ELEVENLABS_API_KEY=(\S+)", open(f"{HERE}/../agent/.env").read()).group(1)
    r = subprocess.run(["curl", "-s", "-X", "POST", "https://api.elevenlabs.io/v1/speech-to-text",
                        "-H", f"xi-api-key: {key}", "-F", "model_id=scribe_v1",
                        "-F", f"file=@{out}", "-F", "timestamps_granularity=word"],
                       capture_output=True, text=True)
    d = json.loads(r.stdout)
    open(f"{HERE}/audio/_verify.json", "w").write(r.stdout)
    words = [w for w in d.get("words", []) if w["type"] == "word" and w["end"] - w["start"] > 0.05]
    toks = [norm(w["text"]) for w in words]
    dups = [(i, toks[i]) for i in range(len(toks) - 1) if toks[i] and toks[i] == toks[i + 1]]
    for n in (2, 3):
        for i in range(len(toks) - 2 * n + 1):
            if toks[i:i + n] == toks[i + n:i + 2 * n] and all(toks[i:i + n]):
                dups.append((i, " ".join(toks[i:i + n])))
    # gaps via VAD on the assembled cut (the editor-grade detector)
    audio = read_audio(out, sampling_rate=16000)
    ts = get_speech_timestamps(audio, _vad_model, sampling_rate=16000,
                               threshold=0.5, min_silence_duration_ms=200, return_seconds=True)
    gaps = []
    for k in range(len(ts) - 1):
        g = ts[k + 1]["start"] - ts[k]["end"]
        if g > VAD_GAP: gaps.append((round(ts[k]["end"], 2), round(g, 2)))
    # boundary integrity via VAD (ASR collapses on tight Tanglish cuts and
    # poisons text/timing checks): a healthy join has speech active or starting
    # within 0.30s after it.
    missing = []
    for e in items[1:]:
        t = e["at"]
        ok = any((s - 0.05 <= t <= en) or (t <= s <= t + 0.30)
                 for s, en in [(x["start"], x["end"]) for x in ts])
        if not ok:
            missing.append((round(t, 2), e["w0"]))
    return len(toks), dups, gaps, missing

def autofix(items, gaps, drops=None):
    fixed = 0
    for T, G in sorted(gaps, reverse=True):
        for idx, e in enumerate(items):
            seg_len = e["src_out"] - e["src_in"]
            if e["at"] - 0.05 <= T < e["at"] + seg_len + 0.05: break
        else: continue
        J = e["at"] + seg_len
        if T + G > J - 0.15:
            tail_dead = max(0, J - T); head_dead = max(0, (T + G) - J)
            e["src_out"] = round(e["src_out"] - max(0, tail_dead - 0.07), 3)
            if idx + 1 < len(items):
                items[idx + 1]["src_in"] = round(items[idx + 1]["src_in"] + max(0, head_dead - 0.05), 3)
        else:
            srcT = e["src_in"] + (T - e["at"])
            right = dict(e); right["src_in"] = round(srcT + G - 0.05, 3); right["why"] = "(flow join)"
            e["src_out"] = round(srcT + 0.07, 3)
            items.insert(idx + 1, right)
        fixed += 1
    # never re-include dropped audio (an autofix split once did)
    for e in items:
        for dd in (drops or []):
            if dd["clip"] != e.get("clip") and src_file(dd["clip"]) != e["file"]: continue
            t0, t1 = dd["start"], dd["end"]
            if e["src_in"] < t0 < e["src_out"] and e["src_out"] <= t1 + 0.1:
                e["src_out"] = round(t0, 3)
            elif t0 - 0.1 <= e["src_in"] < t1:
                e["src_in"] = round(max(e["src_in"], t1), 3)
    items = [e for e in items if e["src_out"] - e["src_in"] > 0.12]
    merged = []  # forward-only invariant
    for e in items:
        if merged and merged[-1]["file"] == e["file"] and e["src_in"] < merged[-1]["src_out"] - 0.02:
            merged[-1]["src_out"] = max(merged[-1]["src_out"], e["src_out"])
        else: merged.append(e)
    items = merged
    pos = 0.0
    for e in items: e["at"] = round(pos, 3); pos += e["src_out"] - e["src_in"]
    return items, pos, fixed

if __name__ == "__main__":
    drops = semantic_retakes()
    print(f"semantic retake pass: {len(drops)} span(s) to drop")
    for d in drops: print(f"  {d['clip']} {d['start']}-{d['end']}: {d.get('reason','')[:70]}")
    items, dur, log = build(drops)
    print(f"\nbuild: {len(items)} segments, {dur:.1f}s")
    for L in log: print("  " + L)
    for rnd in range(1, 6):
        n, dups, gaps, missing = verify(items)
        print(f"\nVERIFY {rnd}: {n} words | dups={len(dups)} | vad-gaps={len(gaps)} | clipped-onsets={len(missing)}")
        for i, t in dups[:6]: print(f"  dup: {t}")
        for t, g in gaps[:8]: print(f"  gap {g}s @ {t}s")
        for t, w in missing[:6]: print(f"  onset clipped @ {t}s: '{w}'")
        for t, w in missing:  # widen the lead so the word survives (bounded)
            for e in items:
                if abs(e["at"] - t) < 0.1 and e.get("_widen", 0) < 3:
                    e["src_in"] = round(e["src_in"] - 0.08, 3)
                    e["_widen"] = e.get("_widen", 0) + 1
        if not gaps and not missing: break
        if gaps: items, dur, _ = autofix(items, gaps, drops)
        else:
            pos = 0.0
            for e in items: e["at"] = round(pos, 3); pos += e["src_out"] - e["src_in"]
            dur = pos
        print(f"  -> adjusted, now {dur:.1f}s")
    # breath-pause stage: dB silences the VAD gate calls "speech" (audible breath)
    for _ in range(2):
        out = assemble(items)
        raw = sh(f'ffmpeg -v info -i "{out}" -af silencedetect=noise=-30dB:d=0.25 -f null -')
        bg, st = [], None
        for m in re.finditer(r"silence_(start|end): ([\d.]+)", raw):
            if m.group(1) == "start": st = float(m.group(2))
            elif st is not None:
                if st > 0.2 and float(m.group(2)) - st > 0.25: bg.append((round(st, 2), round(float(m.group(2)) - st, 2)))
                st = None
        if not bg: break
        items, dur, _ = autofix(items, bg, drops)
        print(f"breath-squeeze: {len(bg)} pause(s), now {dur:.1f}s")
    doc = {"comp": COMP_NAME, "w": 1080, "h": 1920, "fps": FPS,
           "dur": round(dur + 0.5, 2),
           "items": [{k: e[k] for k in ("file", "src_in", "src_out", "at", "why")} for e in items]}
    json.dump(doc, open(f"{HERE}/../engine/rawcut_cuts.json", "w"), indent=1)
    print(f"\nFINAL: {len(items)} segments, {dur:.1f}s -> rawcut_cuts.json")
