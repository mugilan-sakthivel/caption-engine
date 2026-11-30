#!/usr/bin/env python3
"""B-roll pipeline v1 — plan -> fetch -> pick -> stage. Never touches the comp.

    venv/bin/python3 broll.py plan   <run_dir_with_transcript> <slug>
    venv/bin/python3 broll.py fetch  <slug>          # search + thumbnails (free)
    venv/bin/python3 broll.py pick   <slug>          # one batched vision call
    venv/bin/python3 broll.py grab   <slug>          # download winners only

Doctrine (learned from the editor's own sessions, 2026-07-17):
  event footage for real incidents; evidence-splits mid-video; one simple chart
  for abstract claims; movie scenes for feelings; muted always; burned-in text
  croppable-or-reject; 5-10 scanned -> 1-2 picked; thumbnails before downloads.
"""
import json, os, re, subprocess, sys, base64

os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

def key(name):
    m = re.search(rf"{name}=(\S+)", open(f"{ROOT}/agent/.env").read())
    if not m: sys.exit(f"no {name} in agent/.env")
    return m.group(1)

def gpt(messages, model="gpt-5.5"):
    body = json.dumps({"model": model, "messages": messages})
    bf = f"{HERE}/broll/_body.json"
    open(bf, "w").write(body)                      # -d @file: image payloads exceed ARG_MAX
    r = subprocess.run(["curl", "-s", "https://api.openai.com/v1/chat/completions",
                        "-H", f"Authorization: Bearer {key('OPENAI_API_KEY')}",
                        "-H", "Content-Type: application/json", "-d", f"@{bf}"],
                       capture_output=True, text=True)
    j = json.loads(r.stdout)
    if "choices" not in j: sys.exit("openai error: " + r.stdout[:400])
    txt = j["choices"][0]["message"]["content"]
    return re.sub(r"^```(json)?|```$", "", txt.strip(), flags=re.M).strip()

pos = [a for a in sys.argv[1:] if not a.startswith("--") and
       (sys.argv.index(a) == 0 or sys.argv[sys.argv.index(a) - 1] != "--slots")]
cmd, arg1 = pos[0], pos[1]
slug = pos[2] if len(pos) > 2 else arg1
DIR = f"{HERE}/broll/auto/{slug}"
os.makedirs(DIR, exist_ok=True)
PLAN = f"{DIR}/plan.json"

# ---- 1. PLAN: one LLM call over the transcript ------------------------------
if cmd == "plan":
    t = json.load(open(f"{arg1}/transcript.json"))
    words = [w for w in t["words"] if w.get("type", "word") == "word"]
    lines = " ".join(f"[{w['start']:.1f}]{w['text']}" for w in words)
    prompt = (
        "You are a short-form video editor's b-roll planner for a Tamil-English reel about "
        "unemployment/AI/job advice. Transcript below with [comp-second] before each word.\n"
        "Propose b-roll slots. Types: 'event' (real incident footage, youtube/instagram), "
        "'chart' (one simple authoritative chart image), 'movie' (a famous movie scene that "
        "matches the feeling, findable on youtube), 'crowd' (generic topical footage). "
        "Rules: hook (first 3-5s) MUST have event footage; stat claims get charts; "
        "feelings/jokes get movie scenes; not every sentence needs b-roll — breathers stay clean; "
        "5-10 slots total for a ~2min video.\n"
        "Output ONLY JSON array: [{\"t0\":sec,\"t1\":sec,\"type\":\"event|chart|movie|crowd\","
        "\"what\":\"what the viewer should see\",\"yt_query\":\"...\",\"img_query\":\"...or null\","
        "\"layout\":\"hook-split|evidence-split|center-card|full\"}]\n\n" + lines)
    out = gpt([{"role": "user", "content": prompt}])
    json.dump(json.loads(out), open(PLAN, "w"), indent=1)
    print(f"plan: {len(json.loads(out))} slots -> {PLAN}")

# ---- 2. FETCH: search + thumbnails only (charts/movies/events get smarter) --
elif cmd == "fetch":
    plan = json.load(open(PLAN))
    only = None
    if "--slots" in sys.argv:
        only = set(int(x) for x in sys.argv[sys.argv.index("--slots") + 1].split(","))
    for i, slot in enumerate(plan):
        if only is not None and i not in only: continue
        sdir = f"{DIR}/slot{i:02d}"
        os.makedirs(sdir, exist_ok=True)

        if slot["type"] == "chart":
            # image search: the doctrine's "simple authoritative chart" path
            from ddgs import DDGS
            imgs = list(DDGS().images(slot["img_query"] or slot["what"], max_results=10))
            cands = []
            for k, im in enumerate(imgs):
                subprocess.run(["curl", "-sL", "--max-time", "20", "-o",
                                f"{sdir}/cand{k}.jpg", im["image"]], capture_output=True)
                cands.append({"id": f"img{k}", "title": im.get("title", ""), "dur": 0,
                              "url": im.get("url", ""), "thumb": None,
                              "channel": im.get("source", ""), "kind": "image"})
            json.dump(cands, open(f"{sdir}/candidates.json", "w"), indent=1)
            print(f"slot{i:02d} [chart] '{(slot['img_query'] or '')[:50]}' -> {len(cands)} images")
            continue

        if slot["type"] == "movie":
            # LLM brainstorm: 3 scene options (new Tamil / classic Tamil / other), 2 queries each
            ideas = json.loads(gpt([{"role": "user", "content":
                "You pick movie-scene references for a Tamil short-form reel. The moment needs: "
                + slot["what"] + "\nPropose 3 scene options: at least one from a RECENT Tamil film "
                "(last 3 years), at least one CLASSIC Tamil comedy/drama scene, third your best fit "
                "(any language). Prefer famous scenes that are certainly clipped on YouTube. "
                'Output ONLY JSON: [{"movie":"...","year":2024,"scene":"...","queries":["q1","q2"]}]'}]))
            json.dump(ideas, open(f"{sdir}/movie_options.json", "w"), indent=1)
            queries = []
            for op in ideas:
                for q in op["queries"][:2]:
                    queries.append(f"ytsearch4:{' '.join(q.split()[:6])}")
            print(f"slot{i:02d} [movie] options: " + ", ".join(f"{o['movie']} ({o['year']})" for o in ideas))
        elif slot["type"] == "event":
            # identify the specific real incident FIRST, then search its headlines
            heads = json.loads(gpt([{"role": "user", "content":
                "Identify the specific REAL incident(s) in India matching: " + slot["what"] +
                "\nReturn ONLY JSON: a list of 3 exact news-headline-style YouTube search queries "
                "(5-8 words) that NAME the incident/place/event, most-likely-match first."}]))
            json.dump(heads, open(f"{sdir}/incident_queries.json", "w"), indent=1)
            queries = [f"ytsearch5:{' '.join(str(q).split()[:7])}" for q in heads[:3]]
            print(f"slot{i:02d} [event] incident queries: {heads[:3]}")
        else:
            q = slot["yt_query"]
            short_q = " ".join(q.split()[:5])        # humans search in 4-6 words
            queries = [f"ytsearch6:{short_q}", f"ytsearch6:{short_q} shorts"]
        entries, seen = [], set()
        for qq in queries:
            r = subprocess.run(["yt-dlp", "--flat-playlist", "-J", qq],
                               capture_output=True, text=True)
            try:
                for e in json.loads(r.stdout).get("entries", []):
                    if e.get("id") in seen: continue
                    seen.add(e.get("id")); entries.append(e)
            except Exception: pass
        cands = []
        for e in entries:
            dur = e.get("duration") or 0
            if dur and dur > 900: continue           # only skip true long-form
            thumbs = e.get("thumbnails") or []
            turl = thumbs[len(thumbs)//2]["url"] if thumbs else None
            cands.append({"id": e.get("id"), "title": e.get("title"), "dur": dur,
                          "url": e.get("url"), "thumb": turl,
                          "channel": e.get("channel") or e.get("uploader")})
        cands.sort(key=lambda c: 0 if 0 < (c["dur"] or 0) <= 120 else 1)  # shorts first
        # save thumbnails
        for k, c in enumerate(cands[:8]):
            if c["thumb"]:
                subprocess.run(["curl", "-sL", "-o", f"{sdir}/cand{k}.jpg", c["thumb"]],
                               capture_output=True)
        json.dump(cands[:8], open(f"{sdir}/candidates.json", "w"), indent=1)
        print(f"slot{i:02d} [{slot['type']}] -> {len(cands[:8])} candidates")

# ---- 3. PICK: ONE batched vision call over all thumbnails -------------------
elif cmd == "pick":
    plan = json.load(open(PLAN))
    content = [{"type": "text", "text":
        "You are scoring b-roll candidate THUMBNAILS for a 9:16 talking-head reel. "
        "For each slot pick the best 2 candidates. Criteria (the editor's own rules): "
        "(1) the subject must be instantly legible at phone size (a crowd must READ as a crowd); "
        "(2) burned-in text/graphics acceptable ONLY if at top or bottom edge (croppable) — "
        "reject center overlays and news title-bar framing; (3) decent quality; "
        "(4) matches slot's 'what'. Output ONLY JSON: "
        '[{"slot":0,"winners":[candIdx,candIdx],"why":"...","crop_note":"e.g. crop bottom strap"}]'}]
    for i, slot in enumerate(plan):
        sdir = f"{DIR}/slot{i:02d}"
        cj = f"{sdir}/candidates.json"
        if not os.path.exists(cj): continue
        cands = json.load(open(cj))
        content.append({"type": "text", "text":
            f"\nSLOT {i} type={slot['type']} what={slot['what']} layout={slot['layout']}. Candidates:"})
        for k, c in enumerate(cands):
            p = f"{sdir}/cand{k}.jpg"
            if not os.path.exists(p) or os.path.getsize(p) < 2000: continue
            small = f"{sdir}/cand{k}_s.jpg"        # 256px thumb: enough to judge, 10x fewer tokens
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", p,
                            "-vf", "scale=256:-2", small], capture_output=True)
            if not os.path.exists(small): small = p
            b64 = base64.b64encode(open(small, "rb").read()).decode()
            content.append({"type": "text", "text": f"cand{k}: {c['title'][:70]} ({c['dur']}s, {c['channel']})"})
            content.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}", "detail": "low"}})
    out = gpt([{"role": "user", "content": content}])
    json.dump(json.loads(out), open(f"{DIR}/picks.json", "w"), indent=1)
    print("picks -> " + f"{DIR}/picks.json")
    for p in json.loads(out): print(f"  slot{p['slot']}: winners {p['winners']} — {p['why'][:80]}")

# ---- 4. GRAB: download winners only ----------------------------------------
elif cmd == "grab":
    plan = json.load(open(PLAN))
    picks = {p["slot"]: p for p in json.load(open(f"{DIR}/picks.json"))}
    for i, slot in enumerate(plan):
        if i not in picks: continue
        sdir = f"{DIR}/slot{i:02d}"
        cands = json.load(open(f"{sdir}/candidates.json"))
        for w in picks[i]["winners"][:2]:
            if w >= len(cands): continue
            c = cands[w]
            import glob as _g
            if _g.glob(f"{sdir}/win{w}.*"): continue          # already downloaded
            if c.get("kind") == "image":
                subprocess.run(["cp", f"{sdir}/cand{w}.jpg", f"{sdir}/win{w}.jpg"])
                print(f"slot{i:02d} image winner: {c['title'][:60]}")
                continue
            print(f"slot{i:02d} downloading: {c['title'][:60]}")
            subprocess.run(["yt-dlp", "-f", "bv*[height<=1080]+ba/b", "-o",
                            f"{sdir}/win{w}.%(ext)s", "--no-playlist",
                            c["url"] or f"https://www.youtube.com/watch?v={c['id']}"],
                           capture_output=True, text=True)
    print("done — staged in " + DIR)
