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

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ENGINE = f"{ROOT}/engine"
AE = "Adobe After Effects 2026"

def sh(cmd, **kw):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True, **kw)

def ae_script(path):
    r = sh(f"osascript -e 'with timeout of 600 seconds' "
           f"-e 'tell application \"{AE}\" to DoScriptFile \"{path}\"' -e 'end timeout'")
    if r.returncode != 0:
        die("After Effects did not respond (dialog open? app busy?): " + r.stderr.strip()[:200])

def die(msg):
    print("FATAL:", msg); sys.exit(1)

def env_key(name):
    m = re.search(rf"{name}=(\S+)", open(f"{ROOT}/agent/.env").read())
    return m.group(1) if m else die(f"no {name} in agent/.env")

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
scan = json.load(open(f"{ENGINE}/rawcut_scan.json"))
files = {}
for l in scan["layers"]:
    if l.get("file") and l.get("enabled"):
        cid = re.sub(r"\.[^.]+$", "", os.path.basename(l["file"]))
        files[cid] = l["file"]
if not files: die("no video layers with source files in this comp")
print(f"[scan] {len(files)} source clip(s): {', '.join(files)}")

# ---- 2. transcribe each source ---------------------------------------------
KEY = env_key("ELEVENLABS_API_KEY")
for cid, f in files.items():
    if os.path.exists(f"{HERE}/audio/{cid}.json"): continue
    print(f"[transcribe] {cid} ...")
    sh(f'ffmpeg -y -v error -i "{f}" -vn -ac 1 -ar 16000 "{HERE}/audio/{cid}.mp3"')
    r = subprocess.run(["curl", "-s", "-X", "POST", "https://api.elevenlabs.io/v1/speech-to-text",
                        "-H", f"xi-api-key: {KEY}", "-F", "model_id=scribe_v1",
                        "-F", f"file=@{HERE}/audio/{cid}.mp3", "-F", "timestamps_granularity=word"],
                       capture_output=True, text=True)
    if '"words"' not in r.stdout: die(f"transcription failed for {cid}: {r.stdout[:200]}")
    open(f"{HERE}/audio/{cid}.json", "w").write(r.stdout)

# ---- 3. story pass (gpt-5.5): clip order + take selection -------------------
story_path = f"{proj}/story.json"
if not os.path.exists(story_path):
    print("[story] gpt-5.5 planning clip order + takes ...")
    lines = []
    for cid in files:
        d = json.load(open(f"{HERE}/audio/{cid}.json"))
        ws = [w for w in d["words"] if w["type"] == "word"]
        cur, out, last = [], [], None
        for w in ws:
            if last is not None and w["start"] - last > 0.6 and cur:
                out.append(cur); cur = []
            cur.append(w); last = w["end"]
        if cur: out.append(cur)
        lines.append(f"### clip {cid}")
        for seg in out:
            lines.append(f"[{seg[0]['start']:.1f}-{seg[-1]['end']:.1f}] " + " ".join(x["text"] for x in seg))
    prompt = (
        "You are a reels editor doing the STORY PASS of a raw cut. Below are utterances "
        "(with source-second ranges) from raw talking-head clips, possibly recorded out of "
        "order, full of false starts and retakes.\n"
        "Rules:\n"
        "- Understand the narrative and order the clips: hook -> content -> example/demo -> CTA.\n"
        "- Select KEEP spans: for repeated attempts of the same line, keep the LAST COMPLETE take.\n"
        "- Spans may be generous (downstream rules trim gaps/drags); never include a span that is "
        "purely an abandoned attempt.\n"
        "- Drop whole clips that are entirely superseded.\n"
        'Output ONLY JSON: {"ranges":[["<clipid>", start, end, "label"], ...]} in final story order.\n\n'
        + "\n".join(lines))
    okey = env_key("OPENAI_API_KEY")
    body = json.dumps({"model": "gpt-5.5", "messages": [{"role": "user", "content": prompt}]})
    r = subprocess.run(["curl", "-s", "https://api.openai.com/v1/chat/completions",
                        "-H", f"Authorization: Bearer {okey}", "-H", "Content-Type: application/json",
                        "-d", body], capture_output=True, text=True)
    txt = json.loads(r.stdout)["choices"][0]["message"]["content"]
    txt = re.sub(r"^```(json)?|```$", "", txt.strip(), flags=re.M).strip()
    ranges = json.loads(txt)["ranges"]
    story = {"comp": f"RAW CUT - {scan['comp']}", "cache": "semantic_drops.json",
             "files": files, "ranges": ranges}
    json.dump(story, open(story_path, "w"), indent=1)
    for rg in ranges: print(f"  {rg[0]} [{rg[1]}-{rg[2]}] {rg[3][:60]}")
else:
    print("[story] using existing story.json (delete it to re-plan)")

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
