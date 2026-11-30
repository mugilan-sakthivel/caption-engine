#!/usr/bin/env python3
"""Brain 2 — moment-precision b-roll SOURCING (real footage only, no API key).

Pipeline per query:
  yt-dlp keyless search  ->  360p proxy download  ->  PySceneDetect shot bounds
  ->  optical-flow motion score per shot  ->  ranked shot-bounded candidate SEGMENTS.

Fixes the "generic clip, not the exact 2s beat" root cause: instead of handing a whole
video to the picker, we pre-cut every candidate into single-shot segments that never span
an internal cut, drop the near-static ones for free, and rank by real motion — so the
picker (Qwen eyes + Claude taste) only ever sees tight, moving, shot-clean candidates.

  from broll_source import source_beat
  cands = source_beat("bharuch walk-in interview stampede", out_dir, n_videos=4,
                      dur_lo=1.8, dur_hi=6.0, top=6)
  # -> [{video_id, title, seg_path, start, end, dur, motion, thumb}, ...] ranked by motion

CLI:  venv/bin/python3 broll_source.py "<query>" <out_dir>
"""
import json, os, subprocess, sys, tempfile
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
import cv2
import numpy as np
from scenedetect import detect, ContentDetector

HERE = os.path.dirname(os.path.abspath(__file__))


def _run(cmd, timeout=300):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def search(query, n=5, dur_lo=15, dur_hi=1800, retries=3):
    """Keyless yt-dlp search -> [{id,title,duration}] within a duration window.
    Retries with backoff: rapid batches get throttled by YouTube and silently return 0."""
    import time as _t
    r = None
    for attempt in range(retries):
        r = _run(["yt-dlp", "--flat-playlist", "--no-warnings", "-j", f"ytsearch{n*3}:{query}"], timeout=90)
        if r.stdout.strip():
            break
        _t.sleep(4 * (attempt + 1))        # back off, then retry
    if not r or not r.stdout.strip():
        print(f"   [search returned nothing after {retries} tries: {query[:50]}]")
        return []
    out = []
    for line in r.stdout.splitlines():
        try:
            o = json.loads(line)
        except Exception:
            continue
        d = o.get("duration") or 0
        if d and dur_lo <= d <= dur_hi:
            out.append({"id": o.get("id"), "title": (o.get("title") or "")[:80], "duration": d})
        if len(out) >= n:
            break
    return out


def download_proxy(vid, out_dir, max_seconds=240):
    """Download a 360p proxy (first max_seconds) of one video. Returns path or None."""
    os.makedirs(out_dir, exist_ok=True)
    proxy = os.path.join(out_dir, f"{vid}.mp4")
    if os.path.exists(proxy) and os.path.getsize(proxy) > 10000:
        return proxy
    cmd = ["yt-dlp", "--no-warnings", "-S", "res:360,ext:mp4:m4a",
           "--download-sections", f"*0-{max_seconds}", "--force-keyframes-at-cuts",
           "-o", proxy, f"https://www.youtube.com/watch?v={vid}"]
    try:
        r = _run(cmd, timeout=300)
    except subprocess.TimeoutExpired:
        return None
    return proxy if os.path.exists(proxy) and os.path.getsize(proxy) > 10000 else None


def shots(proxy, dur_lo=1.8, dur_hi=6.0):
    """PySceneDetect content-aware shot list, filtered to [dur_lo,dur_hi] second shots."""
    try:
        scenes = detect(proxy, ContentDetector(threshold=27.0), show_progress=False)
    except Exception:
        return []
    out = []
    for s, e in scenes:
        a, b = s.get_seconds(), e.get_seconds()
        if dur_lo <= (b - a) <= dur_hi:
            out.append((round(a, 2), round(b, 2)))
    # if the video is one long shot (no cuts) or gradual, fall back to sliding windows
    if not out:
        cap = cv2.VideoCapture(proxy)
        total = (cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0) / (cap.get(cv2.CAP_PROP_FPS) or 30)
        cap.release()
        t = 0.0
        while t + dur_hi <= total and len(out) < 12:
            out.append((round(t, 2), round(t + (dur_lo + dur_hi) / 2, 2)))
            t += dur_hi
    return out


def motion_score(proxy, start, end, samples=12):
    """Mean optical-flow magnitude across the shot (Farneback). Higher = more motion.
    Near-zero => static screenshot-like shot (reject). CPU, no LLM."""
    cap = cv2.VideoCapture(proxy)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    f0, f1 = int(start * fps), int(end * fps)
    if f1 <= f0 + 1:
        cap.release(); return 0.0
    idxs = np.linspace(f0, f1 - 1, min(samples, f1 - f0)).astype(int)
    prev, mags = None, []
    for fi in idxs:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(fi))
        ok, frame = cap.read()
        if not ok:
            continue
        g = cv2.cvtColor(cv2.resize(frame, (160, 90)), cv2.COLOR_BGR2GRAY)
        if prev is not None:
            flow = cv2.calcOpticalFlowFarneback(prev, g, None, 0.5, 3, 15, 3, 5, 1.2, 0)
            mags.append(float(np.mean(np.hypot(flow[..., 0], flow[..., 1]))))
        prev = g
    cap.release()
    return round(float(np.mean(mags)) if mags else 0.0, 3)


def extract(proxy, start, end, out_path):
    """Cut the shot-bounded segment as its own mp4 (re-encode for clean boundaries)."""
    _run(["ffmpeg", "-y", "-v", "error", "-ss", f"{start}", "-to", f"{end}",
          "-i", proxy, "-an", "-c:v", "libx264", "-preset", "veryfast",
          "-pix_fmt", "yuv420p", out_path], timeout=120)
    return out_path if os.path.exists(out_path) else None


def thumb(seg_path, out_path):
    _run(["ffmpeg", "-y", "-v", "error", "-i", seg_path, "-vf",
          "thumbnail,scale=320:-1", "-frames:v", "1", out_path], timeout=60)
    return out_path if os.path.exists(out_path) else None


def source_beat(query, out_dir, n_videos=4, dur_lo=1.8, dur_hi=6.0, top=6, min_motion=0.25):
    """Full Brain-2 sourcing for one beat. Returns motion-ranked candidate segments."""
    os.makedirs(out_dir, exist_ok=True)
    import time as _t
    vids = search(query, n=n_videos)
    cands = []
    for v in vids:
        proxy = download_proxy(v["id"], os.path.join(out_dir, "proxy"))
        _t.sleep(2.0)                      # be polite: rapid batches get throttled
        if not proxy:
            continue
        for (a, b) in shots(proxy, dur_lo, dur_hi):
            m = motion_score(proxy, a, b)
            if m < min_motion:
                continue                        # drop near-static shots for free
            cands.append({"video_id": v["id"], "title": v["title"],
                          "proxy": proxy, "start": a, "end": b,
                          "dur": round(b - a, 2), "motion": m})
    cands.sort(key=lambda c: c["motion"], reverse=True)
    cands = cands[:top]
    for i, c in enumerate(cands):                # materialize the top segments + thumbs
        seg = os.path.join(out_dir, f"cand{i:02d}.mp4")
        extract(c["proxy"], c["start"], c["end"], seg)
        c["seg_path"] = seg
        c["thumb"] = thumb(seg, os.path.join(out_dir, f"cand{i:02d}.jpg"))
        c.pop("proxy", None)
    return cands


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print('usage: broll_source.py "<query>" <out_dir>'); sys.exit(1)
    q, od = sys.argv[1], sys.argv[2]
    res = source_beat(q, od)
    print(json.dumps(res, indent=1))
    print(f"\n{len(res)} candidates -> {od}")
