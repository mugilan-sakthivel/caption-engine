#!/usr/bin/env python3
"""Stage 1 of the picker: local motion-aware "EYES" via MLX + Qwen3-VL on Apple Silicon.

Ingests an ACTUAL video clip (not frames) and returns a rich text description that
INCLUDES the motion read, the main subject, and any on-screen text. Unlike Claude/GPT
(frame-only, motion-blind), Qwen3-VL reasons over real temporal motion — locally, free,
no paid API, ~5GB peak RAM on an M2 Pro 16GB, ~35-45s/clip.

The TASTE call (keep/reject/rank against BROLL-RULES + Mugilan's exemplars) is Stage 2,
done by Claude reading these descriptions — it never needs to see the video itself.

  venv/bin/python3 picker_qwen.py <clip.mp4> [more.mp4 ...]        # prints descriptions
  from picker_qwen import describe; d = describe("clip.mp4")        # -> {text, seconds}

Design notes (measured 2026-07-20 on M2 Pro 16GB):
- Natural-language prompts generate reliably; rigid multi-field / "output JSON" prompts
  make the 4B-4bit model emit an immediate EOS ("No text generated"). So we ask in prose
  and let Stage 2 (Claude) structure it.
- fps<=2 + resize 448 keeps peak RAM ~4-5.5GB and prompt tokens sane on short clips.
"""
import json, subprocess, sys, os, time, re

MODEL = "mlx-community/Qwen3-VL-4B-Instruct-4bit"

# FLOWING natural questions only. Enumerated "(1)(2)(3)" or "output JSON" prompts make the
# 4B-4bit model emit an immediate EOS ("No text generated"). Comma-separated asks are fine.
# We keep 2 phrasings: the model occasionally EOS-stops even on a good prompt, so on an empty
# result we retry with the shorter fallback + a temperature bump.
PROMPT = (
    "Watch this short video clip across all its frames and describe it for a video editor "
    "in a few sentences, covering how much motion there is and what exactly is moving, the "
    "main subject and whether a human face and its expression are clearly visible, any text "
    "or headline shown on screen, and whether it looks like real footage, a movie scene, or "
    "a static screenshot."
)
PROMPT_FALLBACK = (
    "Describe what happens in this video clip in 3-4 sentences, and say how much motion there "
    "is and what the main subject is."
)


def _run(clip, prompt, fps, resize, max_tokens, temperature):
    r = subprocess.run(
        [sys.executable, "-m", "mlx_vlm", "generate",
         "--model", MODEL, "--video", clip,
         "--fps", str(fps), "--resize-shape", str(resize), str(resize),
         "--max-tokens", str(max_tokens), "--temperature", str(temperature),
         "--prompt", prompt],
        capture_output=True, text=True,
        env={**os.environ, "PATH": os.environ.get("PATH", "") + ":/opt/homebrew/bin"},
    )
    return _extract(r.stdout)


def describe(clip, fps=2.0, resize=448, max_tokens=240):
    """Return {'clip','text','seconds','ok'} — Qwen3-VL's motion-aware description.
    Retries on the 4B model's occasional immediate-EOS empty generation."""
    t = time.time()
    attempts = [(PROMPT, 0.4), (PROMPT_FALLBACK, 0.6), (PROMPT_FALLBACK, 0.8)]
    text = ""
    for prompt, temp in attempts:
        text = _run(clip, prompt, fps, resize, max_tokens, temp)
        if text and len(text) > 20:
            break
    return {"clip": clip, "text": text, "seconds": round(time.time() - t, 1),
            "ok": bool(text and len(text) > 20)}


def _extract(stdout):
    """Pull the generated text out of mlx-vlm's '====='-delimited output."""
    if not stdout:
        return ""
    parts = stdout.split("==========")
    # mlx-vlm layout: [pre] ===== [Files/Prompt + GENERATED] ===== [stats]
    body = parts[1] if len(parts) >= 2 else stdout
    lines = []
    for ln in body.splitlines():
        s = ln.strip()
        if not s or s.startswith(("Files:", "Prompt:", "<|im", "Generation:", "Peak memory:")):
            continue
        if "vision_start" in s or "video_pad" in s:
            continue
        if s == PROMPT[:len(s)] or PROMPT.startswith(s):   # drop echoed prompt lines
            continue
        lines.append(s)
    return " ".join(lines).strip()


if __name__ == "__main__":
    clips = sys.argv[1:]
    if not clips:
        print("usage: picker_qwen.py <clip.mp4> ..."); sys.exit(1)
    out = []
    for clip in clips:
        d = describe(clip)
        name = "/".join(clip.split("/")[-3:])
        print(f"\n### {name}  ({d['seconds']}s, ok={d['ok']})\n{d['text']}")
        out.append(d)
    print("\n---JSON---")
    print(json.dumps(out, indent=1))
