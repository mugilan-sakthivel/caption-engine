#!/usr/bin/env python3
"""Story pass — beat map + take selection, shared by the panel pipeline (run.py)
and the product worker (run_files.py). One copy of the prompt, one copy of the
validation, so they can never drift.

    from story import plan_story
    story = plan_story(files, audio_dir, story_path, comp_name, dims)

files: {clip_id: path} in RECORDING ORDER (sort by id first — camera filenames
ascend). Raises StoryError on unrecoverable failure.
"""
import json, os, re, subprocess

import openai_call

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


class StoryError(RuntimeError):
    pass


def _openai_key():
    """Delegates to the one shared reader (openai_call.api_key) so the key is
    read from exactly one place; keeps raising StoryError so callers that catch
    it are unaffected."""
    try:
        return openai_call.api_key()
    except openai_call.OpenAIError as e:
        raise StoryError(str(e))


def _clip_dur(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                        "-of", "csv=p=0", path], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


PROMPT_HEAD = (
    "You are a reels editor doing the STORY PASS of a raw cut. Below are utterances "
    "(with source-second ranges) from raw talking-head clips, possibly recorded out of "
    "order, full of false starts and retakes.\n"
    "Work in two steps:\n"
    "1. BEAT MAP: identify every DISTINCT content beat across ALL clips (a beat = one "
    "idea, claim, or example the speaker makes). Different clips are often retakes of "
    "the same beats — group them. A beat that appears in only ONE clip is unique "
    "content, not a retake.\n"
    "2. TAKE SELECTION: for each beat keep the LATEST COMPLETE take. The speaker "
    "re-records because earlier attempts failed — clips are listed in recording "
    "order, and a later clip's take of the same beat (including short pickup clips) "
    "supersedes every earlier attempt. Fall back to an earlier take only when the "
    "latest one is incomplete or broken.\n"
    "Rules:\n"
    "- Order beats: hook -> context/origin -> escalation/examples -> analysis -> close/CTA.\n"
    "- A hook beat may deliberately REPEAT near the close as a callback when the "
    "speaker recorded a distinct callback take of it.\n"
    "- EVERY beat must be accounted for: either a kept range, or an entry in "
    "dropped_beats with the reason. NEVER silently drop a beat — especially one that "
    "exists in only one clip.\n"
    "- Every range must contain COMPLETE SENTENCES: start where a sentence starts, "
    "end where it ends. NEVER a fragment. A range under ~5 seconds is almost always "
    "a fragment — if the good take of a beat is short, extend the range to the full "
    "sentence(s) around it. The HOOK especially must be a complete, audible thought.\n"
    "- Spans may be generous (downstream rules trim gaps/drags); never include a span "
    "that is purely an abandoned attempt.\n"
    'Output ONLY JSON: {"ranges":[["<clipid>", start, end, "beat_label"], ...], '
    '"dropped_beats":[["beat_label", "why"], ...]} with ranges in final story order.\n\n'
)


SCRIPT_HEAD = (
    "THE SPEAKER'S PLANNED SCRIPT is below. It is the ground truth for the story: "
    "the beat map IS the script's lines, in the script's order.\n"
    "- For each script line, pick the take that best delivers it (latest complete "
    "take wins). Spelling differs between the script and the transcripts — match by "
    "MEANING, not by letters.\n"
    "- A script line with NO usable take goes in dropped_beats as "
    '["script line: <line>", "never recorded cleanly"] — this receipt matters more '
    "than the cut itself.\n"
    "- Content spoken that is NOT in the script (ad-libs) may be kept only where it "
    "strengthens the story; list every kept ad-lib's beat_label with prefix 'adlib_'.\n"
    "\n--- SCRIPT ---\n{script}\n--- END SCRIPT ---\n\n"
)


def plan_story(files, audio_dir, story_path, comp_name, dims=None, log=print, script=None,
               segments=None):
    """files must already be in recording order (sorted by clip id).
    script: optional planned script text — switches to script-guided mode.
    segments: optional take-segmentation result ({cid: {"usable":[[s,e,label]...]}})
    — utterances outside usable spans are shown struck out so the story pass only
    picks among pre-vetted takes."""
    lines = []
    for cid in files:
        d = json.load(open(f"{audio_dir}/{cid}.json"))
        ws = [w for w in d["words"] if w["type"] == "word"]
        cur, out, last = [], [], None
        for w in ws:
            if last is not None and w["start"] - last > 0.6 and cur:
                out.append(cur); cur = []
            cur.append(w); last = w["end"]
        if cur:
            out.append(cur)
        # segmentation is ADVISORY: only spans it called filler/garbage are struck
        # out. Its "superseded" judgments once vetoed the exact takes the human
        # editor used (measured 80%->66% plan coverage) — take CHOICE stays with
        # the story pass, which sees all clips at once.
        seg = (segments or {}).get(cid)
        filler = [(s, e) for s, e, label in (seg or {}).get("discarded", [])
                  if "filler" in str(label).lower()] if seg else []
        lines.append(f"### clip {cid}")
        for u in out:
            a, b = u[0]["start"], u[-1]["end"]
            mid = (a + b) / 2
            mark = "[filler] " if any(s - 0.2 <= mid <= e + 0.2 for s, e in filler) else ""
            lines.append(f"{mark}[{a:.1f}-{b:.1f}] " + " ".join(x["text"] for x in u))

    prompt = PROMPT_HEAD
    if script and script.strip():
        prompt += SCRIPT_HEAD.format(script=script.strip()[:8000])
        log("[story] script-guided mode (script provided)")
    # STREAMING call: long reasoning turns idle-close a plain request with an empty
    # body (seen repeatedly); a stream keeps bytes flowing so the connection lives.
    body = json.dumps({"model": "gpt-5.5", "stream": True,
                       "stream_options": {"include_usage": True},
                       "messages": [{"role": "user", "content": prompt + "\n".join(lines)}]})
    txt, usage = None, None
    # openai_call retries transient failures only and raises immediately on a
    # terminal one (out of credit, bad key, unknown model) with the server's
    # FULL message — the old loop retried everything three times and truncated
    # the reason at 120 chars, which turned "you are out of credit" into
    # "no usable reply". See rawcut/openai_call.py.
    try:
        stdout = openai_call.call(body, key=_openai_key(), timeout=1200,
                                  stream=True, log=log, what="story")
    except openai_call.OpenAIError as e:
        raise StoryError(f"story pass cannot run — {e}")
    except openai_call.OpenAITransient as e:
        raise StoryError(f"story pass unreachable — {e}")

    parts = []
    for line in stdout.splitlines():
        if not line.startswith("data: "):
            continue
        payload = line[6:].strip()
        if payload == "[DONE]":
            break
        try:
            j = json.loads(payload)
        except ValueError:
            continue
        ch = j.get("choices") or []
        if ch and ch[0].get("delta", {}).get("content"):
            parts.append(ch[0]["delta"]["content"])
        if j.get("usage"):
            usage = j["usage"]
    if not parts:
        # A 200 with no content frames is real: gpt-5 reasoning models can spend
        # the entire token budget thinking and return an empty string. Name that
        # cause instead of blaming the connection.
        raise StoryError(
            "story pass returned a 200 with no content — the model produced only "
            "reasoning tokens and no text. Raise max_completion_tokens or set "
            f"reasoning_effort lower. usage={usage}")
    txt = "".join(parts)

    txt = re.sub(r"^```(json)?|```$", "", txt.strip(), flags=re.M).strip()
    try:
        plan = json.loads(txt)
        ranges = plan["ranges"]
    except (ValueError, KeyError):
        raise StoryError("story pass returned non-JSON output:\n" + txt[:400])
    for b in plan.get("dropped_beats", []):
        log(f"  [dropped] {b[0]}: {b[1][:70]}")
    if not ranges:
        raise StoryError("story pass selected nothing — all clips judged unusable?")
    for rg in ranges:
        cid, s, e = rg[0], float(rg[1]), float(rg[2])
        if cid not in files:
            raise StoryError(f"story pass invented clip '{cid}' (not in this job)")
        d = _clip_dur(files[cid])
        if not (0 <= s < e <= d + 1.0):
            raise StoryError(f"story pass span [{s}-{e}] is outside clip {cid} ({d:.1f}s)")
        if e - s < 3.0:
            log(f"  [warn] beat '{rg[3][:40]}' is only {e-s:.1f}s — likely a sentence "
                f"fragment; verify by ear")

    story = {"comp": comp_name, "cache": "semantic_drops.json", "files": files, "ranges": ranges}
    if usage:
        story["usage"] = {k: usage.get(k) for k in
                          ("prompt_tokens", "completion_tokens", "total_tokens")}
    if dims:
        story.update(dims)
    json.dump(story, open(story_path, "w"), indent=1)
    for rg in ranges:
        log(f"  {rg[0]} [{rg[1]}-{rg[2]}] {rg[3][:60]}")
    return story
