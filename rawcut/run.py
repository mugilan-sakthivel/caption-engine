#!/usr/bin/env python3
"""Raw Cut driver — the one-command pipeline behind the panel button.

    venv/bin/python3 run.py "Comp 2"

scan comp (AE) -> transcribe sources (Scribe) -> story pass (gpt-5.5: clip
order + take selection) -> cut engine (cut.py: VAD, flow, drag, retakes,
verify loop, breath squeeze) -> build "RAW CUT - <comp>" in the open project.

Each comp gets its own project dir (rawcut/projects/<slug>/) so reruns are
deterministic and an approved cut is never clobbered by another comp's run.
"""
import json, os, re, subprocess, sys, time

# CEP panel spawns inherit a minimal PATH without homebrew — ffmpeg would vanish.
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ENGINE = f"{ROOT}/engine"
AE = "Adobe After Effects 2026"

def sh(cmd, **kw):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True, **kw)

def ae_script(path):
    # Run a .jsx in AE via INLINE DoScript (read+eval), NOT DoScriptFile.
    # DoScriptFile is gated by AE's "Allow Scripts to Write Files and Access Network"
    # preference (off by default) and silently fails when disabled; inline DoScript is
    # not gated. We inline any #include so the eval'd script is self-contained.
    # $.evalFile (not raw eval of the text): ExtendScript's eval() chokes on these
    # scripts ("ReferenceError: ) does not have a value @line 1"); $.evalFile evaluates
    # the file properly and resolves #include natively.
    loader = f'$.evalFile("{path}");'.replace('"', '\\"')
    r = subprocess.run(
        ["osascript", "-e", "with timeout of 600 seconds",
         "-e", f'tell application "{AE}" to DoScript "{loader}"', "-e", "end timeout"],
        capture_output=True, text=True)
    if r.returncode != 0:
        die("After Effects did not respond (dialog open? app busy?): " + r.stderr.strip()[:200])

def die(msg):
    print("FATAL:", msg); sys.exit(1)

def env_key(name):
    m = re.search(rf"{name}=(\S+)", open(f"{ROOT}/agent/.env").read())
    return m.group(1) if m else die(f"no {name} in agent/.env")

def _clip_dur(path):
    r = sh(f'ffprobe -v error -show_entries format=duration -of csv=p=0 "{path}"')
    try: return float(r.stdout.strip())
    except ValueError: return 0.0

comp_name = sys.argv[1] if len(sys.argv) > 1 else ""
slug = re.sub(r"[^a-zA-Z0-9]+", "_", comp_name).strip("_").lower() or "active"
proj = f"{HERE}/projects/{slug}"
os.makedirs(proj, exist_ok=True)
os.makedirs(f"{HERE}/audio", exist_ok=True)

# ---- 1. scan the comp -------------------------------------------------------
print(f"[scan] reading comp {comp_name or '(active)'} from AE ...")
json.dump({"compName": comp_name}, open(f"{ENGINE}/rawcut_scan_params.json", "w"))
ae_script(f"{ENGINE}/rawcut_scan.jsx")
time.sleep(1)
_sf = f"{ENGINE}/rawcut_scan.json"
if not os.path.exists(_sf) or os.path.getsize(_sf) == 0:
    die("scan produced no output — After Effects did not run the scan script. "
        "Is a modal dialog open in AE? Is the comp name correct? "
        f"(expected non-empty {_sf})")
scan = json.load(open(_sf))
files = {}
for l in scan["layers"]:
    if l.get("file") and l.get("enabled"):
        cid = re.sub(r"\.[^.]+$", "", os.path.basename(l["file"]))
        files[cid] = l["file"]
# camera filenames ascend in recording order, but comp layers scan TOP-DOWN
# (= reverse recording order). The story prompt promises "clips are listed in
# recording order" — feed them sorted or take selection inverts.
files = dict(sorted(files.items()))
if not files: die("no video layers with source files in this comp")
print(f"[scan] {len(files)} source clip(s): {', '.join(files)}")

# ---- 2. transcribe each source ---------------------------------------------
# asr.py handles engine choice (Scribe 30s-chunked -> local whisper) and refuses to
# return a silently-truncated transcript. The cache is only trusted when it is BOTH
# newer than the source file AND covers the clip — a same-named re-recording or a
# truncated old transcript re-transcribes instead of poisoning the story pass.
sys.path.insert(0, HERE)
from asr import transcribe, coverage_ok
for cid, f in files.items():
    tj = f"{HERE}/audio/{cid}.json"
    if os.path.exists(tj) and os.path.getmtime(tj) > os.path.getmtime(f):
        try:
            _ws = [w for w in json.load(open(tj)).get("words", []) if w.get("type") == "word"]
            if coverage_ok(_ws, f):
                print(f"[transcribe] {cid}: cached ({len(_ws)} words)")
                continue
            print(f"[transcribe] {cid}: cached transcript is truncated — redoing")
        except Exception:
            print(f"[transcribe] {cid}: cached transcript unreadable — redoing")
    print(f"[transcribe] {cid} ...")
    d = transcribe(f, tj)
    print(f"[transcribe] {cid}: {d['engine']}, {len(d['words'])} words")
    if d["engine"].startswith("PARTIAL"):
        # partial coverage on a short pickup clip (trailing breath reads as "signal")
        # shouldn't kill a 20-clip run — warn loudly and continue. Only a LONG clip
        # with a big uncovered tail can hide real content from the story pass.
        _dur = _clip_dur(f)
        _last = d["words"][-1]["end"] if d["words"] else 0
        if _dur > 20 and _dur - _last > 5:
            die(f"transcription of {cid} is badly incomplete ({_last:.0f}s of {_dur:.0f}s) "
                f"on every engine — cannot cut safely. Check the clip's audio ({f})")
        print(f"[transcribe] WARNING: {cid} transcript may miss its last "
              f"{_dur - _last:.1f}s — proceeding, verify this clip's cut by ear")

# ---- 3. story pass (gpt-5.5): clip order + take selection -------------------
story_path = f"{proj}/story.json"
# Cache is keyed by comp NAME, so a new recording reusing a name (e.g. "Comp 1")
# would otherwise inherit the previous recording's plan. Only reuse the cached plan
# if it was built from THIS comp's exact clips; else re-plan and drop derived caches.
_replan = True
if os.path.exists(story_path):
    try:
        _cached = json.load(open(story_path))
        if set(_cached.get("files", {}).keys()) == set(files.keys()):
            _replan = False
        else:
            print("[story] cached plan is for different clips "
                  f"({', '.join(sorted(_cached.get('files', {}).keys()))}) — re-planning for this comp")
            for _c in ("story.json", "semantic_drops.json", "edit_diff.json"):
                try: os.remove(f"{proj}/{_c}")
                except OSError: pass
    except Exception:
        pass  # unreadable cache -> re-plan
if _replan:
    print("[story] gpt-5.5 planning clip order + takes ...")
    from story import plan_story, StoryError
    try:
        plan_story(files, f"{HERE}/audio", story_path, f"RAW CUT - {scan['comp']}",
                   dims={"w": scan["w"], "h": scan["h"], "fps": scan["fps"]})
    except StoryError as e:
        die(str(e))
else:
    print("[story] reusing cached plan (same clips as this comp)")

# ---- 4. cut engine -----------------------------------------------------------
print("[cut] running the cut engine (VAD, flow, drags, retakes, verify) ...")
env = dict(os.environ, RAWCUT_STORY=story_path)
r = subprocess.run([f"{HERE}/venv/bin/python3", f"{HERE}/cut.py"], env=env,
                   capture_output=True, text=True)
print(r.stdout)
if r.returncode != 0: die("cut engine failed:\n" + r.stderr[-800:])

# ---- 5. build in AE ----------------------------------------------------------
print("[build] building the cut in your open project ...")
ae_script(f"{ENGINE}/rawcut_build.jsx")
time.sleep(2)
log = open(f"{ENGINE}/rawcut_build.log").read().replace("\r", "\n")
if "OK" not in log: die("AE build failed: " + log[-300:])
segs = log.count("seg ")
print(f"\nDONE — comp \"RAW CUT - {scan['comp']}\" is in your project ({segs} segments). "
      f"Markers explain every cut; drag any edge you disagree with.")
