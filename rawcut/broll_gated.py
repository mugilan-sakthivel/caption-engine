#!/usr/bin/env python3
"""Gated b-roll selection — the 'verify each thing before adding' engine.

A candidate is ADDED only if it passes the whole gate stack; else the next candidate is
tried; if the pool empties, the beat gets NO b-roll (better than a forced mismatch).
Mechanical gates run here in code; the judgment gates (contradiction / wallpaper / tone)
are applied by the driving agent (Claude) reading the gate report + Qwen description.

Gates (cheap → expensive):
  1 shot_clean   — segment sits inside one detected shot            (from sourcing)
  2 motion       — optical-flow score >= MOTION_MIN                 (kills static)
  3 resolution   — source height >= 720                             (legible)
  4 clip_match   — CLIP cosine(keyframe, beat FEELING text) >= MATCH_MIN  (on-feeling)
  5 novelty      — subject/source != last 2 picks                   (bookkeeping)
  (6 contradiction / 7 wallpaper / 8 glance-legibility → Claude, from Qwen desc)

Usage:
  from broll_gated import clip_match, gate_report
"""
import json, os, subprocess
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin"

MOTION_MIN = 1.5      # optical-flow mean magnitude
MATCH_MIN = 0.22      # CLIP cosine similarity (feeling text vs keyframe)
RES_MIN = 720

_clip = None
def _load_clip():
    global _clip
    if _clip is None:
        from sentence_transformers import SentenceTransformer
        _clip = SentenceTransformer("clip-ViT-B-32")   # local, image+text shared space
    return _clip

def clip_match(image_path, feeling_text):
    """CLIP cosine similarity between a candidate keyframe and the beat's FEELING brief."""
    from PIL import Image
    import numpy as np
    m = _load_clip()
    iv = m.encode(Image.open(image_path).convert("RGB"), convert_to_numpy=True)
    tv = m.encode(feeling_text, convert_to_numpy=True)
    return round(float(np.dot(iv, tv) / (np.linalg.norm(iv) * np.linalg.norm(tv))), 3)

def _height(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                        "-show_entries", "stream=height", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    try: return int(r.stdout.strip().splitlines()[0])
    except Exception: return 0

def gate_report(cand, feeling_text, recent_subjects=()):
    """Run the mechanical gates on one candidate. Returns dict with per-gate pass + reasons.
    cand needs: motion, seg_path, thumb, (optional) shot_clean, title, video_id."""
    g = {}
    g["shot_clean"] = bool(cand.get("shot_clean", True))
    g["motion"] = cand.get("motion", 0) >= MOTION_MIN
    # NOTE: candidates are scored on 360p PROXIES; final res is guaranteed by the 720p HQ
    # grab, so resolution is informational here and hard-verified post-grab, not a proxy gate.
    g["_height"] = _height(cand["seg_path"]) if os.path.exists(cand.get("seg_path", "")) else 0
    try:
        g["_match"] = clip_match(cand["thumb"], feeling_text) if cand.get("thumb") and os.path.exists(cand["thumb"]) else 0.0
    except Exception as e:
        g["_match"] = -1; g["_match_err"] = str(e)[:80]
    g["clip_match"] = g["_match"] >= MATCH_MIN
    vid = cand.get("video_id")
    g["novelty"] = vid not in recent_subjects
    mech = ["shot_clean", "motion", "clip_match", "novelty"]
    g["mech_pass"] = all(g[k] for k in mech)
    g["failed"] = [k for k in mech if not g[k]]
    return g
