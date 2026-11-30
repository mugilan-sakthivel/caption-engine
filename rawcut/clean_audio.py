#!/usr/bin/env python3
"""Speech isolation — keep the human voice, drop background music/noise.

    venv/bin/python3 clean_audio.py <in-media> <out.wav> [--engine demucs|sam]

Engines:
  demucs (default) — Meta htdemucs vocals stem, ungated, CPU (safe next to AE).
  sam              — Meta SAM Audio, text-prompted "human speech"; better on
                     non-music noise, but the HF checkpoints are GATED: request
                     access on huggingface.co/facebook/sam-audio-small and
                     `hf auth login` first. Falls back to demucs if unavailable.

Output: 48kHz 24-bit WAV, loudness-normalized to -14 LUFS (reels standard).
"""
import os, subprocess, sys, tempfile

os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
HERE = os.path.dirname(os.path.abspath(__file__))
PY = f"{HERE}/venv/bin/python3"


def die(msg):
    print("FATAL:", msg); sys.exit(1)


def demucs_vocals(src, workdir):
    r = subprocess.run([PY, "-m", "demucs", "--two-stems=vocals", "-n", "htdemucs",
                        "-d", "cpu", "-o", workdir, src],
                       capture_output=True, text=True)
    if r.returncode != 0:
        die("demucs failed: " + r.stderr[-300:])
    base = os.path.splitext(os.path.basename(src))[0]
    voc = f"{workdir}/htdemucs/{base}/vocals.wav"
    if not os.path.exists(voc):
        die("demucs produced no vocals stem")
    return voc


def sam_speech(src, workdir):
    try:
        from sam_audio import SAMAudio  # noqa: F401  (import shape may differ)
    except ImportError:
        print("[clean] SAM Audio not installed/authorized — using demucs")
        return demucs_vocals(src, workdir)
    # NOTE: wire the real SAM Audio call once checkpoints are accessible:
    #   model = SAMAudio.from_pretrained("facebook/sam-audio-base")
    #   out = model.separate(src, text_prompt="human speech")
    print("[clean] SAM Audio integration pending checkpoint access — using demucs")
    return demucs_vocals(src, workdir)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        die("usage: clean_audio.py <in> <out.wav> [--engine demucs|sam]")
    src, out = sys.argv[1], sys.argv[2]
    engine = sys.argv[sys.argv.index("--engine") + 1] if "--engine" in sys.argv else "demucs"
    with tempfile.TemporaryDirectory() as td:
        voc = sam_speech(src, td) if engine == "sam" else demucs_vocals(src, td)
        r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", voc,
                            "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
                            "-c:a", "pcm_s24le", "-ar", "48000", out],
                           capture_output=True, text=True)
        if r.returncode != 0 or not os.path.exists(out):
            die("normalize failed: " + r.stderr[-200:])
    print(f"OK: clean speech -> {out}")
