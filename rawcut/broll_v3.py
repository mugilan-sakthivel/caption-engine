#!/usr/bin/env python3
"""B-roll finder v3 — reproduces the editor's own Comp 1 b-roll, autonomously.

His method, automated:
  search a SPECIFIC named thing -> scrub INTO several candidates -> judge quality/
  content/timing -> download the winner in HQ -> trim the exact seconds -> place muted.

Pipeline (each step resumable, skip-if-exists):
  slots   write slots.json (the authoritative Comp-1 map)
  search  per slot: yt-dlp flat search (videos) or ddgs (images) -> candidates.json
  proxy   download 360p mp4 proxies for top-N candidates (small, fast, no transcode)
  sheet   extract frames across each proxy -> per-slot contact sheet PNG for the eye
  grab    download winner HQ mp4 (mp4-native) + trim [t_in,t_out] -> segment mp4
  params  write engine/broll_build_params.json for broll_build.jsx

The PICK is done by Claude reading the contact sheets (no paid API), writing picks.json:
  [{"slot":N,"video":"<candidate id or 'his'>","t_in":sec,"t_out":sec,"crop":"..."}]

No transcoding of full clips. Proxies are 360p; winners are downloaded already-mp4.
"""
import json, os, re, subprocess, sys, glob
from PIL import Image

os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
HERE = os.path.dirname(os.path.abspath(__file__))
DL = os.path.expanduser("~/Downloads")
SLUG = os.environ.get("BROLL_SLUG", "comp1_v3")          # multi-video: set BROLL_SLUG per reel
DIR = f"{HERE}/broll/auto/{SLUG}"
os.makedirs(DIR, exist_ok=True)
SLOTS = f"{DIR}/slots.json"
# per-video build meta (comp names + A-roll keep prefixes; empty prefixes => auto-detect A-roll)
SRC_COMP = os.environ.get("BROLL_SRC_COMP", "RAW CUT - Comp 1")
OUT_COMP = os.environ.get("BROLL_OUT_COMP", "BROLL AUTO - Comp 1")
KEEP_PREFIXES = [x for x in os.environ.get("BROLL_KEEP", "IMG_4492,IMG_4493,CE_CAPTIONS").split(",") if x]

# mp4-native HQ format: never needs transcoding for AE import
HQ_FMT = "bv*[ext=mp4][height<=1080]+ba[ext=m4a]/b[ext=mp4][height<=1080]/b[height<=1080]"
PROXY_FMT = "bv*[ext=mp4][height<=480]+ba[ext=m4a]/b[ext=mp4][height<=480]/w"

# --- authoritative Comp-1 slot map (ground truth from BROLL-MAP.md) -----------
SLOT_DEFS = [
    dict(i=0, t0=0.1,  t1=5.2,  type="event", layout="hook-split",
         what="Loyola College Chennai job-fair: dense crowd of students in uniform with umbrellas",
         queries=["Loyola College Chennai job fair freshers crowd",
                  "Loyola College job fair students queue"], his="Loyola College Chennai"),
    dict(i=1, t0=7.3,  t1=12.3, type="event", layout="evidence-split",
         what="people falling / stampede at a walk-in interview when a railing breaks",
         queries=["Bharuch walk-in interview hotel stampede railing",
                  "job interview crowd railing collapse people fall"], his="Bharuch Viral Video"),
    dict(i=2, t0=13.9, t1=18.7, type="chart", layout="center-card",
         what="clean chart: length of tasks AI can do doubling every ~7 months (METR)",
         img_query="length of tasks AI can do doubling every 7 months METR chart",
         his="85b0b7c9"),
    dict(i=3, t0=18.7, t1=23.8, type="crowd", layout="full",
         what="massive dense job-fair crowd, reads instantly as a crowd of job seekers",
         queries=["massive crowd Chennai job fair youth employment",
                  "huge crowd job fair India job seekers"], his="Massive Crowd at Chennai Job Fair"),
    dict(i=4, t0=23.8, t1=31.2, type="chart", layout="center-card",
         what="India unemployment concentrated among educated youth heatmap, 2023 (SWI Fig 2.3)",
         img_query="State of Working India 2023 unemployment educated youth figure heatmap",
         his="figure_"),
    dict(i=5, t0=37.6, t1=42.2, type="movie", layout="center-card",
         what="an interview / office table scene about getting into a job",
         queries=["Tamil movie job interview office scene",
                  "3BHK Tamil movie job interview scene"], his=None),
    dict(i=6, t0=42.2, t1=46.7, type="podcast", layout="center-card",
         what="a wealthy founder/CEO talking on a podcast mic (short clip)",
         queries=["startup founder podcast short clip advice",
                  "Indian CEO founder interview short reel mic"], his=None),
    dict(i=7, t0=46.7, t1=56.0, type="movie", layout="center-card",
         what="a person working at a laptop in an office, focused/satisfied (project done, enjoying it)",
         queries=["Tamil movie software engineer working laptop office scene",
                  "man working laptop office happy focused Tamil movie",
                  "coding working late laptop office scene movie"], his="dragon"),
    dict(i=8, t0=61.6, t1=76.0, type="movie", layout="center-card",
         what="a big crowd gathering from a MOVIE or a real famous event (students/people together), reel-worthy not corporate stock",
         queries=["12th Fail motivation restart students scene",
                  "Tamil movie college students crowd gathering scene",
                  "graduation convocation students crowd celebration"], his=None),
    dict(i=9, t0=78.2, t1=83.8, type="screenrec", layout="center-card",
         what="LinkedIn job search screen recording (SELF-SHOT — placeholder only)",
         queries=[], his="SELF"),
    dict(i=10, t0=84.2, t1=94.0, type="movie", layout="center-card",
         what="ONE person on a phone call, SERIOUS / professional tone (calling about a job), not two laughing lovers",
         queries=["Tamil movie man serious phone call office scene",
                  "VIP 2 Dhanush serious phone call job scene",
                  "man calling recruiter serious phone conversation movie"], his=None),
    dict(i=11, t0=94.0, t1=98.6, type="movie", layout="center-card",
         what="a video-interview / online interview call scene (laptop, formal)",
         queries=["online video call job interview scene short film",
                  "work from home video interview laptop scene"], his=None),
]

# active slot list: a per-video slots.json overrides the built-in Comp-1 defs
ACTIVE = json.load(open(SLOTS)) if os.path.exists(SLOTS) else SLOT_DEFS

def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)

def frames_from(video, outdir, n=8):
    """extract n frames evenly across the video into outdir/f*.jpg"""
    os.makedirs(outdir, exist_ok=True)
    d = run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=nk=1:nw=1", video]).stdout.strip()
    try: dur = float(d)
    except Exception: dur = 0
    if dur <= 0: return []
    out = []
    for k in range(n):
        t = dur * (k + 0.5) / n
        fp = f"{outdir}/f{k}.jpg"
        run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", video,
             "-frames:v", "1", "-vf", "scale=320:-2", fp])
        if os.path.exists(fp): out.append((t, fp))
    return out

def tile(images_with_labels, outpath, cols=8, cell=(320, 180)):
    """images_with_labels: list of (label, path). Tile into a grid PNG."""
    from PIL import ImageDraw
    if not images_with_labels: return
    rows = (len(images_with_labels) + cols - 1) // cols
    W, H = cell[0] * cols, cell[1] * rows
    canvas = Image.new("RGB", (W, H), (18, 18, 18))
    dr = ImageDraw.Draw(canvas)
    for idx, (label, p) in enumerate(images_with_labels):
        r, c = divmod(idx, cols)
        try:
            im = Image.open(p).convert("RGB"); im.thumbnail((cell[0]-4, cell[1]-18))
            canvas.paste(im, (c*cell[0]+2, r*cell[1]+16))
        except Exception: pass
        dr.text((c*cell[0]+4, r*cell[1]+3), label[:46], fill=(120, 230, 120))
    canvas.save(outpath)

# -----------------------------------------------------------------------------
cmd = sys.argv[1] if len(sys.argv) > 1 else "help"
only = None
if "--slots" in sys.argv:
    only = set(int(x) for x in sys.argv[sys.argv.index("--slots")+1].split(","))
def want(i): return only is None or i in only

if cmd == "slots":
    json.dump(SLOT_DEFS, open(SLOTS, "w"), indent=1)
    print(f"wrote {len(SLOT_DEFS)} slots -> {SLOTS}")

elif cmd == "search":
    for s in ACTIVE:
        if not want(s["i"]): continue
        sd = f"{DIR}/slot{s['i']:02d}"; os.makedirs(sd, exist_ok=True)
        if s["type"] == "screenrec":
            json.dump([], open(f"{sd}/candidates.json", "w")); print(f"slot{s['i']:02d} SELF-SHOT — skip"); continue
        if s["type"] == "chart":
            from ddgs import DDGS
            imgs = list(DDGS().images(s["img_query"], max_results=10))
            cands = []
            for k, im in enumerate(imgs):
                run(["curl", "-sL", "--max-time", "20", "-o", f"{sd}/cand{k}.jpg", im["image"]])
                cands.append(dict(id=f"img{k}", kind="image", title=im.get("title", ""),
                                  url=im.get("url", ""), src=im.get("image", "")))
            json.dump(cands, open(f"{sd}/candidates.json", "w"), indent=1)
            print(f"slot{s['i']:02d} [chart] -> {len(cands)} images"); continue
        entries, seen = [], set()
        for q in s["queries"]:
            r = run(["yt-dlp", "--flat-playlist", "-J", f"ytsearch6:{q}"])
            try:
                for e in json.loads(r.stdout).get("entries", []):
                    if e.get("id") in seen: continue
                    seen.add(e.get("id")); entries.append(e)
            except Exception: pass
        cands = []
        for e in entries:
            dur = e.get("duration") or 0
            if dur and dur > 1800: continue
            cands.append(dict(id=e.get("id"), kind="video", title=e.get("title"),
                              dur=dur, url=e.get("url") or f"https://youtube.com/watch?v={e.get('id')}",
                              channel=e.get("channel") or e.get("uploader")))
        cands.sort(key=lambda c: 0 if 0 < (c["dur"] or 0) <= 180 else 1)
        json.dump(cands[:8], open(f"{sd}/candidates.json", "w"), indent=1)
        print(f"slot{s['i']:02d} [{s['type']}] -> {len(cands[:8])} candidates")

elif cmd == "proxy":
    for s in ACTIVE:
        if not want(s["i"]): continue
        sd = f"{DIR}/slot{s['i']:02d}"
        cj = f"{sd}/candidates.json"
        if not os.path.exists(cj): continue
        cands = json.load(open(cj))
        for c in cands[:5]:
            if c.get("kind") == "image": continue
            if glob.glob(f"{sd}/proxy_{c['id']}.*"): continue
            print(f"slot{s['i']:02d} proxy {c['id']}: {c['title'][:50]}")
            # 360p, first 4 min only -> small + fast + cool laptop (frames don't need full clip)
            run(["yt-dlp", "-f", PROXY_FMT, "--no-playlist", "--no-warnings",
                 "--download-sections", "*0:00-04:00", "-o",
                 f"{sd}/proxy_{c['id']}.%(ext)s", c["url"]], timeout=300)
    print("proxies done")

elif cmd == "sheet":
    for s in ACTIVE:
        if not want(s["i"]): continue
        sd = f"{DIR}/slot{s['i']:02d}"
        cj = f"{sd}/candidates.json"
        if not os.path.exists(cj): continue
        cands = json.load(open(cj))
        tiles = []
        for c in cands[:6]:
            if c.get("kind") == "image":
                p = f"{sd}/cand{c['id'][3:]}.jpg" if c["id"].startswith("img") else None
                if p and os.path.exists(p): tiles.append((f"{c['id']}", p))
                continue
            px = glob.glob(f"{sd}/proxy_{c['id']}.*")
            if not px: continue
            fr = frames_from(px[0], f"{sd}/fr_{c['id']}", n=8)
            for t, fp in fr:
                tiles.append((f"{c['id']}@{t:.0f}s", fp))
        sheet = f"{DIR}/sheet_slot{s['i']:02d}.png"
        tile(tiles, sheet, cols=8)
        print(f"slot{s['i']:02d} sheet -> {sheet}  ({len(tiles)} frames; what={s['what'][:40]})")

elif cmd == "grab":
    picks = {p["slot"]: p for p in json.load(open(f"{DIR}/picks.json"))}
    def crop_vf(p):                                     # ffmpeg crop filter from crop_top/bot
        cf, cb = float(p.get("crop_top", 0)), float(p.get("crop_bot", 0))
        if cf <= 0 and cb <= 0: return None
        return f"crop=iw:ih*{1-cf-cb:.4f}:0:ih*{cf:.4f}"
    def crop_img(path, p):                              # PIL crop for stills
        cf, cb = float(p.get("crop_top", 0)), float(p.get("crop_bot", 0))
        if cf <= 0 and cb <= 0: return
        im = Image.open(path); W, H = im.size
        im.crop((0, int(H*cf), W, int(H*(1-cb)))).save(path)
    for s in ACTIVE:
        if s["i"] not in picks: continue
        p = picks[s["i"]]; sd = f"{DIR}/slot{s['i']:02d}"; v = p["video"]
        for old in glob.glob(f"{sd}/segment.*"): os.remove(old)     # always rebuild
        # ---- image-type picks (census figure, chart image) --------------------
        if v == "hisfig":
            run(["cp", f"{HERE}/broll/census/figure_2_3_unemployment_educated_youth.png", f"{sd}/segment.png"])
            crop_img(f"{sd}/segment.png", p); print(f"slot{s['i']:02d} census figure (cropped)"); continue
        if v.startswith("img"):
            k = v[3:]; run(["cp", f"{sd}/cand{k}.jpg", f"{sd}/segment.png"])
            crop_img(f"{sd}/segment.png", p); print(f"slot{s['i']:02d} chart image"); continue
        # ---- video-type picks -------------------------------------------------
        src = None
        if v.startswith("his:"):                        # his own downloaded clip
            hits = glob.glob(f"{DL}/*Massive Crowd at Chennai*") if "MassiveChennai" in v else \
                   (glob.glob(f"{DL}/*{s['his']}*") if s.get("his") else [])
            if hits: src = hits[0]
        else:
            hq = glob.glob(f"{sd}/hq_{v}.*")
            if not hq:
                cands = {c["id"]: c for c in json.load(open(f"{sd}/candidates.json"))}
                url = cands.get(v, {}).get("url") or f"https://youtube.com/watch?v={v}"
                print(f"slot{s['i']:02d} HQ dl {v}")
                run(["yt-dlp", "-f", HQ_FMT, "--no-playlist", "-o", f"{sd}/hq_{v}.%(ext)s", url], timeout=600)
                hq = glob.glob(f"{sd}/hq_{v}.*")
            src = hq[0] if hq else None
        if not src: print(f"slot{s['i']:02d} NO SOURCE for {v}"); continue
        ti, to = float(p["t_in"]), float(p["t_out"]); seg = f"{sd}/segment.mp4"
        args = ["ffmpeg", "-y", "-v", "error", "-ss", f"{ti:.2f}", "-i", src, "-t", f"{to-ti:.2f}"]
        vf = crop_vf(p)
        if vf: args += ["-vf", vf]
        args += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-an", "-pix_fmt", "yuv420p", seg]
        run(args)
        print(f"slot{s['i']:02d} segment {ti:.1f}-{to:.1f}s{' cropped' if vf else ''} -> {seg}")
    print("grab done")

elif cmd == "params":
    picks = {p["slot"]: p for p in json.load(open(f"{DIR}/picks.json"))}
    items = []
    for s in ACTIVE:
        if s["i"] not in picks: continue
        p = picks[s["i"]]; sd = f"{DIR}/slot{s['i']:02d}"
        f = None
        for ext in ("mp4", "png", "jpg"):
            if os.path.exists(f"{sd}/segment.{ext}"): f = f"{sd}/segment.{ext}"; break
        if not f: continue
        dur = round(float(p["t_out"]) - float(p["t_in"]), 2) if float(p["t_out"]) > 0 else round(s["t1"]-s["t0"], 2)
        items.append(dict(file=f, srcStart=0.0, at=s["t0"], dur=dur,
                          layout=p.get("layout", "center-card"),   # hook-split|center-card|full
                          label=f"s{s['i']} {s['what'][:30]}"))
    params = dict(srcComp=SRC_COMP, outComp=OUT_COMP,
                  keepPrefixes=KEEP_PREFIXES, items=items)
    op = f"{HERE}/../engine/broll_build_params.json"
    json.dump(params, open(op, "w"), indent=1)
    print(f"wrote {len(items)} build items -> {op}")

else:
    print(__doc__)
