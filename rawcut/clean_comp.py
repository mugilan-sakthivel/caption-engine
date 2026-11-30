#!/usr/bin/env python3
"""Panel button driver — clean the ACTIVE comp's audio to speech-only and lay it
back into the comp as a new audio layer (original layers untouched).

    venv/bin/python3 clean_comp.py ["Comp Name"]

Flow: export comp audio (render queue, audio-only) -> demucs vocals (CPU) ->
loudnorm -14 LUFS -> save WAV next to the comp's project -> import + add layer
"CLEAN SPEECH" at t=0. Mute the original clip audio in AE if you like the result.
"""
import json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ENGINE = f"{ROOT}/engine"
AE = "Adobe After Effects 2026"
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
PY = f"{HERE}/venv/bin/python3"

def die(msg):
    print("FATAL:", msg); sys.exit(1)

def ae_script(path, timeout=600):
    loader = f'$.evalFile("{path}");'.replace('"', '\\"')
    r = subprocess.run(["osascript", "-e", f"with timeout of {timeout} seconds",
                        "-e", f'tell application "{AE}" to DoScript "{loader}"',
                        "-e", "end timeout"], capture_output=True, text=True)
    if r.returncode != 0:
        die("After Effects did not respond: " + r.stderr.strip()[:200])

comp_name = sys.argv[1] if len(sys.argv) > 1 else ""
stamp = time.strftime("%H%M%S")
base = f"/tmp/claude-cleancomp-{stamp}"

# 1. export the comp's edited audio (audio-only render, fast)
print("[1/3] exporting comp audio from AE ...")
json.dump({"compName": comp_name, "previewBase": base,
           "outJson": base + "_info.json", "logPath": f"{ENGINE}/comp_export.log"},
          open(f"{ENGINE}/comp_export_params.json", "w"))
ae_script(f"{ENGINE}/comp_export.jsx")
time.sleep(2)
aif = base + ".aif"
if not os.path.exists(aif) or os.path.getsize(aif) == 0:
    die("comp audio export produced nothing — is a dialog open in AE?")
info = json.load(open(base + "_info.json"))
comp = info.get("comp", comp_name or "comp")

# 2. isolate speech (demucs on CPU — never fights AE for the GPU)
print("[2/3] isolating speech (Meta demucs, CPU — takes a minute or two) ...")
out_dir = f"{HERE}/clean_out"
os.makedirs(out_dir, exist_ok=True)
safe = "".join(c if c.isalnum() or c in " -_" else "_" for c in comp)
out_wav = f"{out_dir}/{safe} - clean speech.wav"
r = subprocess.run([PY, f"{HERE}/clean_audio.py", aif, out_wav],
                   capture_output=True, text=True)
print(r.stdout.strip())
if r.returncode != 0 or not os.path.exists(out_wav):
    die("clean_audio failed: " + r.stderr[-300:])

# 3. lay it back into the comp
print("[3/3] adding CLEAN SPEECH layer to the comp ...")
json.dump({"comp": comp, "file": out_wav},
          open(f"{ENGINE}/add_clean_audio_params.json", "w"))
try:
    os.remove(f"{ENGINE}/add_clean_audio.log")
except OSError:
    pass
ae_script(f"{ENGINE}/add_clean_audio.jsx")
time.sleep(1)
log = ""
try:
    log = open(f"{ENGINE}/add_clean_audio.log").read()
except OSError:
    pass
if "OK" not in log:
    die("layer add failed: " + log[-200:])
print(f'\nDONE — "CLEAN SPEECH" layer added to "{comp}" (file: {out_wav}).')
print("Original audio untouched — mute the clip audio layers to A/B the result.")
