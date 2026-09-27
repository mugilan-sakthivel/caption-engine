#!/usr/bin/env python3
"""One place that reads the OpenAI key and one place that decides whether a
failed call is worth retrying.

Why this exists (2026-07-29): a raw-cut run died with

    [story] attempt 1 got no usable reply ({"error": {"message": "You exceeded
    your current quota, please check your plan and billing details. For mo) — retrying
    [story] attempt 2 ... [story] attempt 3 ...
    FATAL: story pass got no usable reply from the model after 3 tries

Three separate defects made a one-line problem unreadable:

1. The retry loop retried a TERMINAL error. `insufficient_quota` cannot succeed
   on a second attempt — the loop burned three 1200s-timeout calls to learn
   nothing, and reported the outcome as "no usable reply" (which reads like a
   model or parsing problem) instead of "your key is out of credit".
2. The error was truncated at 120 characters, cutting the message mid-word at
   "For mo" — the actual instruction ("check your plan and billing details")
   was in the response body and thrown away.
3. `cut.py` did the same thing but then SILENTLY DEGRADED: on three failures it
   printed a warning and returned `[]`, so a billing problem quietly shipped a
   worse cut (no semantic retake removal) rather than stopping.

So: classify before retrying, never truncate a diagnosis, and let the caller
decide whether degrading is acceptable — but only for reasons that are actually
transient.
"""
import json
import os
import re
import shutil
import subprocess
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV = f"{ROOT}/agent/.env"

# Error codes that will NEVER succeed on retry — the fix is an action by the
# human (top up, rotate the key, change the model), not another request.
TERMINAL_CODES = {
    "insufficient_quota",      # out of credit  <- what bit us
    "invalid_api_key",
    "account_deactivated",
    "model_not_found",
    "unsupported_value",
    "context_length_exceeded",
    "billing_hard_limit_reached",
    "billing_not_active",      # billing switched off (measured 2026-09-27)
}
TERMINAL_STATUS = {400, 401, 403, 404}


class OpenAIError(RuntimeError):
    """Terminal: retrying cannot help. The message is the full server text."""


class OpenAITransient(RuntimeError):
    """Worth another attempt (5xx, rate limit, idle-closed stream, timeout)."""


# ---- the model BACKEND (2026-09-27) --------------------------------------------
# OpenAI API billing is off on this machine, so every story/cut/segment call died
# with `insufficient_quota`. The Codex CLI (`codex exec`, the owner's ChatGPT
# plan, gpt-5.5) answers the same prompt. RAWCUT_LLM picks:
#   codex   always Codex (no OpenAI key needed)
#   openai  always the API (the old behaviour)
#   auto    (default) the API first; on a TERMINAL API error (out of credit, bad
#           key, no key) Codex answers instead, once, and the log says so.
# Codex's answer is handed back in the API's own wire format (an SSE stream for
# stream=True, a chat-completion JSON otherwise), so no caller changes its parser.
CODEX_MODEL = os.environ.get("RAWCUT_CODEX_MODEL", "gpt-5.5")
CODEX_EFFORT = os.environ.get("RAWCUT_CODEX_EFFORT", "medium")


def backend():
    b = os.environ.get("RAWCUT_LLM", "auto").strip().lower()
    return b if b in ("codex", "openai", "auto") else "auto"


def _prompt_of(body):
    """chat/completions body → one plain prompt (roles kept as headings)."""
    req = json.loads(body) if isinstance(body, str) else body
    out = []
    for m in req.get("messages", []):
        c = m.get("content")
        if isinstance(c, list):  # multimodal parts: text only (images are not sent)
            c = "\n".join(p.get("text", "") for p in c if isinstance(p, dict) and p.get("type") == "text")
        out.append(c if m.get("role") == "user" else f"[{m.get('role', 'system')}]\n{c}")
    return "\n\n".join(out)


def codex_complete(prompt, timeout=1200, log=print, what="model"):
    """One `codex exec` turn: prompt on stdin, the final answer from -o. Runs in
    an empty temp dir, read-only sandbox, the owner's own config ignored, no
    OpenAI key in its env (the plan answers, never the billed key)."""
    exe = shutil.which("codex") or "/opt/homebrew/bin/codex"
    with tempfile.TemporaryDirectory(prefix="rawcut-codex-") as d:
        out = os.path.join(d, "answer.txt")
        cmd = [exe, "exec", "-s", "read-only", "--skip-git-repo-check", "--ephemeral",
               "--ignore-user-config", "--ignore-rules", "--color", "never",
               "-m", CODEX_MODEL, "-c", f"model_reasoning_effort={CODEX_EFFORT}",
               "-C", d, "-o", out, "-"]
        env = {k: v for k, v in os.environ.items() if k != "OPENAI_API_KEY"}
        env["PATH"] = env.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"
        log(f"[{what}] asking Codex ({CODEX_MODEL}, {CODEX_EFFORT})")
        try:
            r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, cwd=d,
                               env=env, timeout=timeout)
        except subprocess.TimeoutExpired:
            raise OpenAITransient(f"{what}: codex did not answer within {timeout}s")
        text = open(out).read() if os.path.exists(out) else ""
        if r.returncode != 0 or not text.strip():
            tail = (r.stderr or r.stdout or "").strip()[-600:]
            if re.search(r"usage.limit|not logged in|unauthorized|codex login", tail, re.I):
                raise OpenAIError(f"{what}: Codex cannot answer — {tail}")
            raise OpenAITransient(f"{what}: codex exec failed (exit {r.returncode}): {tail}")
        return text


def _as_wire(text, stream):
    """Codex's text in the API's shape, so every caller's parser reads it as-is."""
    if stream:
        frame = {"choices": [{"index": 0, "delta": {"content": text}}]}
        return f"data: {json.dumps(frame)}\n\ndata: [DONE]\n"
    return json.dumps({"choices": [{"index": 0, "message": {"role": "assistant", "content": text}}]})


def _via_codex(body, timeout, stream, log, what):
    return _as_wire(codex_complete(_prompt_of(body), timeout=timeout, log=log, what=what), stream)


def api_key():
    """The single reader. Three modules each had their own copy of this regex.
    With RAWCUT_LLM=codex no key is needed: a marker is returned so callers
    that skip their model step on a missing key still run it."""
    if backend() == "codex":
        return "codex-plan"
    try:
        text = open(ENV).read()
    except OSError as e:
        raise OpenAIError(f"cannot read {ENV}: {e}")
    m = re.search(r"OPENAI_API_KEY=(\S+)", text)
    if not m:
        raise OpenAIError(f"no OPENAI_API_KEY in {ENV}")
    key = m.group(1)
    # A placeholder is a configuration mistake, not an auth failure — say so
    # before spending 1200 seconds finding out.
    if key.startswith(("your-", "sk-xxx", "<")) or len(key) < 20:
        raise OpenAIError(f"OPENAI_API_KEY in {ENV} looks like a placeholder, not a key")
    return key


def classify(stdout, returncode=0):
    """Inspect a raw curl body and raise the RIGHT kind of error.

    Returns None when the body carries no API error, so the caller proceeds to
    its own parsing. Never truncates the server's message: that text is the
    only thing that tells the human what to actually do.
    """
    if returncode != 0 and not stdout:
        raise OpenAITransient(f"curl exited {returncode} with no body (network/timeout)")
    if not stdout or not stdout.strip():
        # A streaming call that idle-closes yields an empty body. Genuinely
        # worth retrying — this is the case the original loop was written for.
        raise OpenAITransient("empty response body (connection idle-closed?)")

    # An error can arrive as a plain JSON object, or as an SSE `data:` frame on
    # a streaming call. Check both, since story.py streams and cut.py does not.
    err = None
    try:
        err = (json.loads(stdout) or {}).get("error")
    except ValueError:
        frames = [l for l in stdout.splitlines() if l.startswith("data: ")]
        if not frames:
            # Neither valid JSON nor an SSE stream — a gateway/proxy HTML error
            # page ("502 Bad Gateway") lands here. Transient, and it must be
            # named: returning None sent this to the caller's JSON parser, which
            # reported a confusing parse error instead of retrying.
            raise OpenAITransient(
                f"non-JSON, non-SSE response (gateway error?): {stdout.strip()[:200]}")
        for line in frames:
            try:
                err = (json.loads(line[6:].strip()) or {}).get("error")
            except ValueError:
                continue
            if err:
                break
    if not err:
        return None

    code = err.get("code") or err.get("type") or ""
    message = err.get("message") or json.dumps(err)
    if code in TERMINAL_CODES:
        raise OpenAIError(f"{code}: {message}")
    raise OpenAITransient(f"{code or 'error'}: {message}")


def call(body, key=None, timeout=1200, stream=False, attempts=3, log=print, what="model"):
    """POST to chat/completions, retrying ONLY transient failures.

    Returns curl's stdout for the caller to parse (streaming callers still need
    to walk their own SSE frames). Raises OpenAIError immediately on a terminal
    failure — no retry, full message, so the log says "out of credit" the first
    time instead of "no usable reply" three times.
    """
    if backend() == "codex":
        return _via_codex(body, timeout, stream, log, what)
    try:
        key = key or api_key()
    except OpenAIError as e:
        if backend() == "auto":
            log(f"[{what}] no usable OpenAI key ({e}) — Codex answers instead")
            return _via_codex(body, timeout, stream, log, what)
        raise
    cmd = ["curl", "-sN" if stream else "-s", "--max-time", str(timeout),
           "https://api.openai.com/v1/chat/completions",
           "-H", f"Authorization: Bearer {key}",
           "-H", "Content-Type: application/json", "-d", body]
    last = None
    for attempt in range(attempts):
        r = subprocess.run(cmd, capture_output=True, text=True)
        try:
            classify(r.stdout, r.returncode)
            return r.stdout
        except OpenAIError as e:
            if backend() == "auto":    # out of credit / bad key: the plan answers
                log(f"[{what}] OpenAI refused ({str(e)[:160]}) — Codex answers instead")
                return _via_codex(body, timeout, stream, log, what)
            raise                      # terminal: stop now, tell the truth
        except OpenAITransient as e:
            last = e
            if attempt + 1 < attempts:
                delay = 2 ** attempt   # 1s, 2s — the failures we retry are slow anyway
                log(f"[{what}] attempt {attempt + 1}/{attempts} failed ({e}) "
                    f"— retrying in {delay}s")
                time.sleep(delay)
    if backend() == "auto":
        log(f"[{what}] OpenAI failed {attempts}x (last: {str(last)[:160]}) — Codex answers instead")
        return _via_codex(body, timeout, stream, log, what)
    raise OpenAITransient(f"{what}: {attempts} attempts all failed — last: {last}")
