#!/usr/bin/env python3
"""Per-clip TAKE SEGMENTATION — v2 stage between transcribe and story.

One small LLM call per clip (parallel across clips) labels every span of the
clip as a complete take / false start / filler, and groups retakes of the same
line so only the LATEST COMPLETE attempt of each is marked usable. Small
context per call = far higher accuracy than one giant story prompt — this is
where paraphrased re-says die.

    from segment import segment_clips
    segs = segment_clips(files, audio_dir)   # {clip_id: {"usable": [[s,e,why],...],
                                             #            "attempts": N, "kept": M}}
Failure of one clip's call degrades to "whole clip usable" (the story pass then
works exactly as v1) — segmentation can only help, never block a job.
"""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

PROMPT = (
    "You are a video editor's take-segmentation pass for ONE raw talking-head clip. "
    "Below are the clip's utterances with [start-end] source seconds. The speaker "
    "records a line, stumbles, and re-records — often several times, sometimes "
    "paraphrased. Your job:\n"
    "1. Group utterances into LINES (the same intended sentence/beat, even when "
    "re-said with different words).\n"
    "2. In each group, the LATEST COMPLETE attempt is the good take. Everything "
    "earlier in that group is superseded; incomplete trailing attempts are broken.\n"
    "3. Mark filler (long umms, coughs, silence-talk like 'okay okay', restarted "
    "connectors) as unusable.\n"
    'Output ONLY JSON: {"usable":[[start,end,"short label"],...],'
    '"discarded":[[start,end,"superseded|false_start|filler"],...]}\n'
    "usable spans must be COMPLETE SENTENCES (start where the sentence starts, end "
    "where it ends), in chronological order, non-overlapping. Be precise with the "
    "second values — use the utterance timestamps.\n\n"
)


def _openai_key():
    """Third copy of this regex, now delegating to the one shared reader.
    Keeps returning None (rather than raising) because this caller treats a
    missing key as "skip the model step", not as a failure."""
    try:
        import openai_call
        return openai_call.api_key()
    except Exception:
        return None


def _utterances(cid, audio_dir):
    d = json.load(open(f"{audio_dir}/{cid}.json"))
    ws = [w for w in d["words"] if w["type"] == "word"]
    cur, out, last = [], [], None
    for w in ws:
        if last is not None and w["start"] - last > 0.6 and cur:
            out.append(cur); cur = []
        cur.append(w); last = w["end"]
    if cur:
        out.append(cur)
    return out, (ws[-1]["end"] if ws else 0.0)


def _call(prompt):
    body = json.dumps({"model": "gpt-5.5", "stream": True,
                       "messages": [{"role": "user", "content": prompt}]})
    for _ in range(3):
        r = subprocess.run(["curl", "-sN", "--max-time", "600",
                            "https://api.openai.com/v1/chat/completions",
                            "-H", f"Authorization: Bearer {_openai_key()}",
                            "-H", "Content-Type: application/json", "-d", body],
                           capture_output=True, text=True)
        parts = []
        for line in r.stdout.splitlines():
            if not line.startswith("data: "):
                continue
            p = line[6:].strip()
            if p == "[DONE]":
                break
            try:
                j = json.loads(p)
                ch = j.get("choices") or []
                if ch and ch[0].get("delta", {}).get("content"):
                    parts.append(ch[0]["delta"]["content"])
            except ValueError:
                continue
        if parts:
            return "".join(parts)
    return None


def _segment_one(cid, audio_dir, clip_dur):
    utts, last_word = _utterances(cid, audio_dir)
    if not utts:
        return cid, None
    lines = [f"[{u[0]['start']:.1f}-{u[-1]['end']:.1f}] " + " ".join(x["text"] for x in u)
             for u in utts]
    txt = _call(PROMPT + f"### clip {cid} (speech to {last_word:.1f}s)\n" + "\n".join(lines))
    if not txt:
        return cid, None
    txt = re.sub(r"^```(json)?|```$", "", txt.strip(), flags=re.M).strip()
    try:
        d = json.loads(txt)
        usable = []
        for s, e, why in d.get("usable", []):
            s, e = float(s), float(e)
            if 0 <= s < e <= clip_dur + 1.0 and e - s >= 0.6:
                usable.append([round(s, 2), round(e, 2), str(why)[:60]])
        if not usable:
            return cid, None
        return cid, {"usable": usable,
                     "attempts": len(usable) + len(d.get("discarded", [])),
                     "kept": len(usable),
                     "discarded": [[round(float(s), 2), round(float(e), 2), str(w)[:40]]
                                   for s, e, w in d.get("discarded", [])]}
    except (ValueError, KeyError, TypeError):
        return cid, None


def segment_clips(files, audio_dir, log=print):
    """files: {cid: path}. Returns {cid: seg or None}; None = treat whole clip usable."""
    durs = {}
    for cid, p in files.items():
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                            "-of", "csv=p=0", p], capture_output=True, text=True)
        try:
            durs[cid] = float(r.stdout.strip())
        except ValueError:
            durs[cid] = 1e9
    out = {}
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(_segment_one, cid, audio_dir, durs[cid]): cid for cid in files}
        for f in futs:
            cid, seg = f.result()
            out[cid] = seg
            if seg:
                log(f"[segment] {cid}: {seg['kept']} usable take(s) of {seg['attempts']} span(s)")
            else:
                log(f"[segment] {cid}: no segmentation (whole clip stays usable)")
    return out
