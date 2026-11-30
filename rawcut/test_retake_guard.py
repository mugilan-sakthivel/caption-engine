#!/usr/bin/env python3
"""Pins the retake ground-truth guard (regression: video67, 2026-09-07).

verify() re-transcribes the ASSEMBLED cut; dense cuts make Scribe invent repeats.
Acting on a phantom repeat deletes unique content with no receipt -- on video67 it
deleted the founder's own name from a YC application video. A retake may only be
cut when the phrase genuinely repeats in the SOURCE transcript.

Run: venv/bin/python3 test_retake_guard.py
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
norm = lambda t: re.sub(r"[^\w]", "", t.lower())

# (clip, phrase, expect_cut) -- measured from projects/video67 source transcripts
CASES = [
    ("IMG_6696", "uh this is muhilan",                   False),  # his NAME; said once
    ("IMG_6702", "you will have the entire video",       False),
    ("IMG_6703", "and currently im solving the problem", False),
    ("IMG_6704", "a video editor for reels",             False),
    ("IMG_6702", "edited in your account",               False),
    ("IMG_6702", "entire simple flow",                   False),
    ("IMG_6703", "where we are right now",               True),   # genuine repeat
    ("IMG_6702", "it can do captions",                   True),
    ("IMG_6702", "dont want to",                         True),
    ("IMG_6703", "so many projects",                     True),
]

def src_text(clip):
    p = f"{HERE}/audio/{clip}.json"
    if not os.path.exists(p):
        print(f"SKIP: {p} missing (run the video67 job first)"); sys.exit(0)
    ws = [w for w in json.load(open(p))["words"] if w["type"] == "word"]
    return " ".join(norm(w["text"]) for w in ws)

def repeats_in_source(clip, phrase):
    ph = phrase.strip()
    return bool(ph) and src_text(clip).count(ph) >= 2

fail = 0
for clip, phrase, expect in CASES:
    got = repeats_in_source(clip, phrase)
    ok = got == expect
    fail += not ok
    print(f"{'ok  ' if ok else 'FAIL'}  cut={got!s:5} want={expect!s:5}  {clip}  '{phrase}'")
print(f"\n{len(CASES)-fail}/{len(CASES)} passed")
sys.exit(1 if fail else 0)
