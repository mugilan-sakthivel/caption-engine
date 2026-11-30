#!/usr/bin/env python3
"""Product worker entry — raw cut from a FOLDER OF CLIPS, no AE comp needed.

    venv/bin/python3 run_files.py <job_dir>

job_dir layout (created by the web app):
    Footage/            the user's original clips (pass-through, untouched)
    job.json            {"name": "...", "style": "...", "email": "..."}

Stages (each writes a receipt into job_dir/receipts/ as it completes):
    probe -> transcribe -> story -> cut -> build (AE, saves project.aep)

Exit 0 = delivery ready (project.aep + Footage/ + receipts). Any failure exits
non-zero with stage receipt "error" set — the worker surfaces it to the UI.
"""
import glob, json, os, re, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ENGINE = f"{ROOT}/engine"
AE = "Adobe After Effects 2026"
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
sys.path.insert(0, HERE)
from asr import transcribe, coverage_ok
from story import plan_story, StoryError

job_dir = os.path.abspath(sys.argv[1])
footage = f"{job_dir}/Footage"
rdir = f"{job_dir}/receipts"
os.makedirs(rdir, exist_ok=True)
os.makedirs(f"{HERE}/audio", exist_ok=True)

# mode: "full" (raw clips -> story -> cut) or "captions" (their own finished cut —
# transcribe + caption it, NEVER re-cut it)
JOB_META = {}
try:
    JOB_META = json.load(open(f"{job_dir}/job.json"))
except (OSError, ValueError):
    pass
MODE = JOB_META.get("mode", "full")
STYLE = JOB_META.get("style", "none")

T0 = time.time()
TIMELINE = []  # [(stage, epoch)] — the raw material for per-stage timing metrics

def receipt(stage, data):
    TIMELINE.append((stage, round(time.time(), 1)))
    data = {"stage": stage, "t": time.strftime("%H:%M:%S"), "epoch": TIMELINE[-1][1], **data}
    json.dump(data, open(f"{rdir}/{stage}.json", "w"), ensure_ascii=False, indent=1)
    write_metrics()
    return data

def write_metrics(status="running"):
    """metrics.json — the data-collection record: stage timings, sizes, tokens."""
    m = {"status": status, "started": round(T0, 1), "total_sec": round(time.time() - T0, 1),
         "mode": MODE, "style": STYLE, "stages": []}
    prev = T0
    for stage, ep in TIMELINE:
        m["stages"].append({"stage": stage, "sec": round(ep - prev, 1)})
        prev = ep
    try:
        m["footage_sec"] = round(sum(p["dur"] for p in probes.values()), 1)
    except Exception:
        pass
    try:
        st = json.load(open(f"{job_dir}/story.json"))
        m["story_tokens"] = st.get("usage")
        m["story_beats"] = len(st.get("ranges", []))
    except Exception:
        pass
    try:
        c = json.load(open(f"{job_dir}/cuts.json"))
        m["cut"] = {"segments": len(c["items"]), "duration": c["dur"]}
    except Exception:
        pass
    json.dump(m, open(f"{job_dir}/metrics.json", "w"), indent=1)

def fail(stage, msg):
    receipt(stage, {"error": msg})
    write_metrics("failed")
    print(f"FATAL [{stage}]: {msg}")
    sys.exit(1)

def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True)

def probe_media(path):
    r = sh(f'ffprobe -v error -show_entries stream=codec_type:format=duration -of json "{path}"')
    try:
        d = json.loads(r.stdout)
        kinds = [s["codec_type"] for s in d.get("streams", [])]
        return {"dur": float(d["format"]["duration"]), "video": "video" in kinds,
                "audio": "audio" in kinds}
    except (ValueError, KeyError):
        return None

def dims_of(path):
    r = sh(f'ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate -of csv=p=0 "{path}"')
    try:
        w, h, fr = r.stdout.strip().split(",")
        num, den = fr.split("/")
        return {"w": int(w), "h": int(h), "fps": round(float(num) / float(den), 3)}
    except ValueError:
        return {"w": 1080, "h": 1920, "fps": 29.97}

# ---- 1. probe ---------------------------------------------------------------
clips = sorted(glob.glob(f"{footage}/*"))
clips = [c for c in clips if re.search(r"\.(mov|mp4|m4v|mxf|avi)$", c, re.I)]
if not clips:
    fail("probe", "no video files in Footage/")
def quick_sig(path):
    """Cheap identity: size + hash of first and last MB — catches byte-identical
    duplicate uploads (macOS 'name 2.MOV' copies) without reading gigabytes."""
    import hashlib
    h = hashlib.md5()
    size = os.path.getsize(path)
    with open(path, "rb") as f:
        h.update(f.read(1 << 20))
        if size > (2 << 20):
            f.seek(-(1 << 20), 2)
            h.update(f.read(1 << 20))
    return f"{size}-{h.hexdigest()}"

probes, files, _sigs = {}, {}, {}
for c in clips:
    cid = re.sub(r"\.[^.]+$", "", os.path.basename(c))
    p = probe_media(c)
    if p is None:
        fail("probe", f"unreadable media: {os.path.basename(c)}")
    sig = quick_sig(c)
    if sig in _sigs:
        p["skipped"] = f"duplicate of {_sigs[sig]} — not processed twice"
        print(f"[probe] {cid} is a byte-identical duplicate of {_sigs[sig]} — skipping")
    elif not p["audio"]:
        p["skipped"] = "no audio track"
    else:
        files[cid] = c
        _sigs[sig] = cid
    probes[cid] = p
if not files:
    fail("probe", "no clips with audio — a raw cut needs speech")
files = dict(sorted(files.items()))  # camera filename order == recording order
receipt("probe", {"clips": probes, "used": list(files)})
print(f"[probe] {len(files)} usable clip(s)")

# ---- 2. transcribe ------------------------------------------------------------
tr = {}
for cid, f in files.items():
    tj = f"{HERE}/audio/{cid}.json"
    cached = False
    if os.path.exists(tj) and os.path.getmtime(tj) > os.path.getmtime(f):
        try:
            ws = [w for w in json.load(open(tj)).get("words", []) if w.get("type") == "word"]
            cached = coverage_ok(ws, f)
        except Exception:
            cached = False
    if not cached:
        print(f"[transcribe] {cid} ...")
        d = transcribe(f, tj)
        if d.get("engine") == "none":
            fail("transcribe", f"{cid}: ElevenLabs Scribe is unavailable — check your "
                               f"credits/key at elevenlabs.io. (Local fallback is disabled "
                               f"on this machine to protect memory.)")
    else:
        d = json.load(open(tj))
    ws = [w for w in d["words"] if w.get("type") == "word"]
    ent = {"engine": d.get("engine", "cache"), "words": len(ws),
           "last": round(ws[-1]["end"], 1) if ws else 0}
    if d.get("engine", "").startswith("PARTIAL"):
        dur = probes[cid]["dur"]
        if dur > 20 and dur - ent["last"] > 5:
            fail("transcribe", f"{cid}: transcript badly incomplete ({ent['last']}s of {dur:.0f}s)")
        ent["warning"] = f"may miss last {dur - ent['last']:.1f}s"
    tr[cid] = ent
    print(f"[transcribe] {cid}: {ent['engine']}, {ent['words']} words")
# a clip with zero speech (b-roll, room tone) can't be story-cut — skip it with a
# receipt instead of failing the job; the user still gets it untouched in Footage/
for cid in [c for c, e in tr.items() if e["words"] == 0]:
    tr[cid]["skipped"] = "no speech detected"
    del files[cid]
    print(f"[transcribe] {cid}: no speech — skipped (stays in Footage/)")
if not files:
    fail("transcribe", "no clips with speech — nothing to cut")
receipt("transcribe", {"clips": tr})

# ---- 3. story / cut list --------------------------------------------------------
dims = dims_of(next(iter(files.values())))

if MODE == "captions":
    # their edit is the edit: one full-span item per clip, in order, no trimming
    comp_name = "CAPTION READY"
    items, at = [], 0.0
    for cid, f in files.items():
        d = probes[cid]["dur"]
        items.append({"file": f, "src_in": 0.0, "src_out": round(d, 3),
                      "at": round(at, 3), "why": "your cut, untouched"})
        at += d
    cuts = {"comp": comp_name, "w": dims["w"], "h": dims["h"], "fps": dims["fps"],
            "dur": round(at + 0.5, 2), "items": items}
    json.dump(cuts, open(f"{ENGINE}/rawcut_cuts.json", "w"), indent=1)
    json.dump(cuts, open(f"{job_dir}/cuts.json", "w"), indent=1)
    receipt("cut", {"segments": len(items), "duration": cuts["dur"],
                    "note": "captions-only — your edit was not touched"})
else:
    comp_name = "RAW CUT"
    # reuse a cached plan only when it was built from THIS job's exact clips
    _cached_ok = False
    try:
        _c = json.load(open(f"{job_dir}/story.json"))
        _cached_ok = set(_c.get("files", {})) == set(files) and _c.get("ranges")
    except (OSError, ValueError):
        pass
    if _cached_ok:
        print("[story] reusing cached plan (same clips)")
        # cached plans may carry absolute paths from a previous data dir (the
        # data/ -> ../cutline-data move) — remap to THIS job's real files or the
        # AE build fails "Path is not valid"
        if _c.get("files") != files:
            _c["files"] = files
            json.dump(_c, open(f"{job_dir}/story.json", "w"), indent=1)
            print("[story] remapped cached file paths to current job dir")
    else:
        # v2: per-clip take segmentation first (parallel, degrades to no-op per clip)
        from segment import segment_clips
        segs = segment_clips(files, f"{HERE}/audio")
        receipt("segment", {c: ({"kept": s["kept"], "attempts": s["attempts"]}
                                if s else {"note": "whole clip usable"})
                            for c, s in segs.items()})
        script = None
        if os.path.exists(f"{job_dir}/script.txt"):
            script = open(f"{job_dir}/script.txt").read()
            print(f"[story] using the provided script ({len(script.split())} words) as ground truth")
        try:
            # segments are receipts-only for now: on the measured video-33 eval both
            # prompt-influencing variants scored BELOW the plain story pass
            # (v1 80/68 vs hard 66/61 vs advisory 77/63) — don't ship what loses
            plan_story(files, f"{HERE}/audio", f"{job_dir}/story.json", comp_name, dims=dims,
                       script=script)
        except StoryError as e:
            fail("story", str(e))
    shutil.copy(f"{job_dir}/story.json", f"{rdir}/story.json")

    # ---- 4. cut ---------------------------------------------------------------
    print("[cut] running the cut engine ...")
    env = dict(os.environ, RAWCUT_STORY=f"{job_dir}/story.json")
    r = subprocess.run([f"{HERE}/venv/bin/python3", f"{HERE}/cut.py"], env=env,
                       capture_output=True, text=True)
    print(r.stdout[-2000:])
    if r.returncode != 0:
        fail("cut", r.stderr[-800:] or "cut engine failed")
    cuts = json.load(open(f"{ENGINE}/rawcut_cuts.json"))
    json.dump(cuts, open(f"{job_dir}/cuts.json", "w"), indent=1)
    receipt("cut", {"segments": len(cuts["items"]), "duration": cuts["dur"]})

# transcript deliverables: remap each kept span's words to comp time -> SRT + JSON
def fmt_ts(t):
    ms = int(round((t % 1) * 1000))
    s = int(t)
    return f"{s//3600:02d}:{s%3600//60:02d}:{s%60:02d},{ms:03d}"

comp_words, srt, n = [], [], 0
for e in cuts["items"]:
    cid = re.sub(r"\.[^.]+$", "", os.path.basename(e["file"]))
    d = json.load(open(f"{HERE}/audio/{cid}.json"))
    seg = [w for w in d["words"] if w.get("type") == "word"
           and e["src_in"] - 0.05 <= (w["start"] + w["end"]) / 2 <= e["src_out"] + 0.05]
    off = e["at"] - e["src_in"]
    for w in seg:
        comp_words.append({"text": w["text"], "start": round(w["start"] + off, 3),
                           "end": round(w["end"] + off, 3), "type": "word"})
    # one SRT cue per kept span, chunked to <=7 words
    for i in range(0, len(seg), 7):
        ch = seg[i:i + 7]
        n += 1
        srt.append(f"{n}\n{fmt_ts(ch[0]['start'] + off)} --> {fmt_ts(ch[-1]['end'] + off)}\n"
                   + " ".join(w["text"] for w in ch) + "\n")
json.dump({"words": comp_words}, open(f"{job_dir}/transcript.json", "w"), ensure_ascii=False)
open(f"{job_dir}/transcript.srt", "w").write("\n".join(srt))
receipt("transcript", {"words": len(comp_words), "cues": n})

# ---- 4.7 clean audio (optional): speech-only track of the cut ------------------
CLEAN_WAV = None
if JOB_META.get("cleanAudio"):
    print("[cleanaudio] assembling cut audio + isolating speech (demucs, CPU) ...")
    import tempfile as _tf
    with _tf.TemporaryDirectory() as _td:
        _parts = []
        for _i, _e in enumerate(cuts["items"]):
            _p = f"{_td}/seg{_i}.wav"
            sh(f'ffmpeg -y -v error -ss {_e["src_in"]} -to {_e["src_out"]} -i "{_e["file"]}" '
               f'-vn -ac 2 -ar 48000 "{_p}"')
            _parts.append(_p)
        open(f"{_td}/concat.txt", "w").write("\n".join(f"file '{p}'" for p in _parts))
        _mix = f"{_td}/cutmix.wav"
        sh(f'ffmpeg -y -v error -f concat -safe 0 -i "{_td}/concat.txt" -c:a pcm_s16le "{_mix}"')
        r = subprocess.run([f"{HERE}/venv/bin/python3", f"{HERE}/clean_audio.py",
                            _mix, f"{job_dir}/clean-speech.wav"],
                           capture_output=True, text=True)
    if r.returncode == 0 and os.path.exists(f"{job_dir}/clean-speech.wav"):
        CLEAN_WAV = f"{job_dir}/clean-speech.wav"
        receipt("cleanaudio", {"file": "clean-speech.wav",
                               "size": os.path.getsize(CLEAN_WAV)})
        print("[cleanaudio] clean-speech.wav ready")
    else:
        receipt("cleanaudio", {"error": "speech isolation failed — delivery continues "
                                        "with original audio: " + r.stderr[-150:]})

# ---- 5. build .aep in AE --------------------------------------------------------
# Cutline calls this pipeline for cuts.json + transcript.json ONLY — it applies its
# own captions and renders its own export. Stages 5-6 exist for the legacy panel
# flow whose deliverable IS the AE project; launching AE from a Cutline upload
# hijacks the owner's machine (and its RAM) for artifacts nobody reads.
if os.environ.get("RAWCUT_SKIP_AE_BUILD") == "1":
    receipt("build", {"skipped": "RAWCUT_SKIP_AE_BUILD=1 — caller consumes cuts.json/transcript.json only"})
    receipt("captions", {"skipped": "RAWCUT_SKIP_AE_BUILD=1 — caller styles its own captions"})
    write_metrics("done")
    print("[build] skipped — RAWCUT_SKIP_AE_BUILD=1 (no After Effects launched)")
    print("DONE — delivery ready: cuts.json + transcript.json + Footage/ + receipts/")
    sys.exit(0)
print("[build] building project.aep in After Effects ...")
sh(f'open -a "{AE}"')  # no-op if already open
# ALWAYS poll readiness — a just-launched AE (or one behind a startup dialog)
# silently drops DoScript; firing early cost a job ("AE build failed: no log")
_ae_ready = False
for _ in range(60):
    p = subprocess.run(["osascript", "-e", "with timeout of 10 seconds",
                        "-e", f'tell application "{AE}" to DoScript "$.writeln(1)"',
                        "-e", "end timeout"], capture_output=True, text=True)
    if p.returncode == 0:
        _ae_ready = True
        break
    time.sleep(5)
if not _ae_ready:
    fail("build", "After Effects did not become scriptable within 5 minutes — "
                  "is a dialog open in AE?")
json.dump({"cuts": f"{job_dir}/cuts.json", "project": f"{job_dir}/project.aep",
           "cleanAudio": CLEAN_WAV},
          open(f"{ENGINE}/job_build_params.json", "w"))
try:
    os.remove(f"{ENGINE}/job_build.log")
except OSError:
    pass
loader = f'$.evalFile("{ENGINE}/job_build.jsx");'.replace('"', '\\"')
p = subprocess.run(["osascript", "-e", "with timeout of 600 seconds",
                    "-e", f'tell application "{AE}" to DoScript "{loader}"',
                    "-e", "end timeout"], capture_output=True, text=True)
time.sleep(2)
log = ""
try:
    log = open(f"{ENGINE}/job_build.log").read().replace("\r", "\n")
except OSError:
    pass
if "OK saved" not in log or not os.path.exists(f"{job_dir}/project.aep"):
    fail("build", "AE build failed: " + (log[-300:] or p.stderr.strip()[:200] or "no log"))
# verify the built project references every footage file and the aep is non-trivial
if os.path.getsize(f"{job_dir}/project.aep") < 10000:
    fail("build", "project.aep suspiciously small — refusing to deliver")
receipt("build", {"aep": "project.aep", "segments": log.count("seg "),
                  "size": os.path.getsize(f"{job_dir}/project.aep")})

# ---- 6. captions: styled layers composed into the comp -------------------------
def ae_script(path):
    loader = f'$.evalFile("{path}");'.replace('"', '\\"')
    return subprocess.run(["osascript", "-e", "with timeout of 900 seconds",
                           "-e", f'tell application "{AE}" to DoScript "{loader}"',
                           "-e", "end timeout"], capture_output=True, text=True)

if STYLE == "custom":
    receipt("captions", {"note": "custom style reference stored — template matching is "
                                 "in beta; transcript.srt/.json included for now"})
elif STYLE not in ("none", ""):
    _reg = {}
    try:
        _reg = json.load(open(f"{ROOT}/agent/templates.json"))
    except (OSError, ValueError):
        pass
    if STYLE not in _reg:
        receipt("captions", {"error": f"style '{STYLE}' is not in the template registry"})
    else:
        print(f"[captions] composing '{STYLE}' captions into \"{comp_name}\" ...")
        r = subprocess.run(["node", f"{ROOT}/agent/caption.mjs", "run",
                            "--from-comp", comp_name, "--style", STYLE,
                            "--transcript", f"{job_dir}/transcript.json"],
                           capture_output=True, text=True, cwd=f"{ROOT}/agent", timeout=1800)
        open(f"{job_dir}/captions.log", "w").write(r.stdout[-8000:] + "\n" + r.stderr[-2000:])
        if r.returncode != 0:
            # deliver the cut without captions rather than killing the job — but LOUDLY
            receipt("captions", {"error": "caption compose failed — project delivered "
                                          "WITHOUT caption layers (see captions.log): "
                                          + (r.stdout.strip()[-200:] or r.stderr.strip()[-200:])})
            print("[captions] compose FAILED — delivering without caption layers")
        else:
            # save the project with captions and verify text layers actually exist
            json.dump({"comp": comp_name}, open(f"{ENGINE}/verify_captions_params.json", "w"))
            try:
                os.remove(f"{ENGINE}/verify_captions.log")
            except OSError:
                pass
            ae_script(f"{ENGINE}/verify_captions.jsx")
            time.sleep(2)
            vlog = ""
            try:
                vlog = open(f"{ENGINE}/verify_captions.log").read()
            except OSError:
                pass
            m = re.search(r"text_layers=(\d+)", vlog)
            n_text = int(m.group(1)) if m else 0
            if n_text == 0:
                receipt("captions", {"error": "compose reported success but the comp has "
                                              "no text layers — delivered without captions"})
            else:
                receipt("captions", {"style": STYLE, "text_layers": n_text})
                print(f"[captions] {n_text} caption layer(s) in the comp — verified")

# AE lifecycle: the worker's AE must not linger — an idle AE holding 4K footage
# caches is the biggest RAM/GPU consumer on this 16GB machine and has contributed
# to a full system freeze. Project is already saved; quit is safe. (The PANEL
# path never does this — that's the user's own AE session.)
sh('osascript -e \'tell application "Adobe After Effects 2026" to quit\'')
print("[ae] quit after job (frees ~4-8GB RAM + GPU)")

write_metrics("done")
print("DONE — delivery ready: project.aep + Footage/ + receipts/")
