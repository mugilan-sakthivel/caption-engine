#!/usr/bin/env python3
"""Pins the class of defect behind the 2026-07-29 raw-cut failure.

Run: python3 rawcut/test_openai_call.py   (no pytest needed)

Each test names the bug it guards. If one of these breaks, the failure mode it
protects against has been reopened — a run that burns three long timeouts on an
unretryable error, reports it as "no usable reply", or silently ships a worse cut.
"""
import json
import sys

import openai_call as oc

QUOTA = json.dumps({"error": {
    "message": ("You exceeded your current quota, please check your plan and billing "
                "details. For more information on this error, read the docs: "
                "https://platform.openai.com/docs/guides/error-codes/api-errors."),
    "type": "insufficient_quota", "param": None, "code": "insufficient_quota"}})

fails = []


def check(name, fn):
    try:
        fn()
        print(f"  ok   {name}")
    except AssertionError as e:
        print(f"  FAIL {name}: {e}")
        fails.append(name)


def raises(kind, body, returncode=0):
    try:
        oc.classify(body, returncode)
    except kind as e:
        return str(e)
    except Exception as e:                                    # wrong class
        raise AssertionError(f"raised {type(e).__name__} not {kind.__name__}: {e}")
    raise AssertionError(f"did not raise {kind.__name__}")


print("BUG 1 — a quota error was retried three times (it can never succeed)")
check("insufficient_quota is TERMINAL, not transient",
      lambda: raises(oc.OpenAIError, QUOTA))
check("a 5xx-shaped error stays TRANSIENT",
      lambda: raises(oc.OpenAITransient,
                     json.dumps({"error": {"code": "server_error", "message": "upstream"}})))
check("an idle-closed empty body stays TRANSIENT (the case retry was built for)",
      lambda: raises(oc.OpenAITransient, ""))

print("BUG 2 — the reason was truncated at 120 chars, cutting it at 'For mo'")


def full_message():
    msg = raises(oc.OpenAIError, QUOTA)
    assert "billing details" in msg, f"diagnosis truncated: {msg!r}"
    assert "platform.openai.com" in msg, f"the actionable URL was dropped: {msg!r}"
    assert len(msg) > 120, f"still truncated to {len(msg)} chars"


check("the FULL server message survives, including the URL", full_message)

print("BUG 3 — an error inside an SSE frame was invisible (story.py streams)")
check("an error in a `data:` frame is still classified",
      lambda: raises(oc.OpenAIError, "data: " + QUOTA + "\n\ndata: [DONE]\n"))

print("Guards on the shared reader")
check("a successful body classifies as no-error (returns None)",
      lambda: (_ for _ in ()).throw(AssertionError("classify() should return None"))
      if oc.classify(json.dumps({"choices": [{"message": {"content": "hi"}}]})) is not None
      else None)
check("a non-JSON body with no data: frames is TRANSIENT, not a crash",
      lambda: raises(oc.OpenAITransient, "<html>502 Bad Gateway</html>"))
check("curl exiting non-zero with no body is TRANSIENT",
      lambda: raises(oc.OpenAITransient, "", 28))

print("Regression: terminal errors must NEVER be retried by call()")


def call_does_not_retry_terminal():
    attempts = {"n": 0}

    class FakeRun:
        def __init__(self, stdout):
            self.stdout, self.returncode = stdout, 0

    def fake(*a, **k):
        attempts["n"] += 1
        return FakeRun(QUOTA)

    real = oc.subprocess.run
    oc.subprocess.run = fake
    oc.os.environ["RAWCUT_LLM"] = "openai"      # the API-only behaviour this pins
    try:
        try:
            oc.call("{}", key="sk-test-0123456789012345678901234567890", log=lambda *_: None)
        except oc.OpenAIError:
            pass
        else:
            raise AssertionError("call() swallowed a terminal error")
    finally:
        oc.subprocess.run = real
        oc.os.environ.pop("RAWCUT_LLM", None)
    assert attempts["n"] == 1, f"retried a terminal error {attempts['n']} times (must be 1)"


check("call() makes exactly ONE request on a quota error", call_does_not_retry_terminal)

print("2026-09-27: auto mode hands a terminal API error to Codex, in the API's wire format")


def auto_falls_to_codex():
    attempts = {"n": 0, "codex": 0}

    class FakeRun:
        def __init__(self, stdout):
            self.stdout, self.returncode = stdout, 0

    def fake(*a, **k):
        attempts["n"] += 1
        return FakeRun(QUOTA)

    def fake_codex(prompt, **k):
        attempts["codex"] += 1
        assert "hello" in prompt, "the user message must reach Codex"
        return '{"ranges": []}'

    real_run, real_codex = oc.subprocess.run, oc.codex_complete
    oc.subprocess.run, oc.codex_complete = fake, fake_codex
    oc.os.environ["RAWCUT_LLM"] = "auto"
    try:
        body = json.dumps({"messages": [{"role": "user", "content": "hello"}]})
        plain = oc.call(body, key="sk-test-0123456789012345678901234567890", log=lambda *_: None)
        assert json.loads(plain)["choices"][0]["message"]["content"] == '{"ranges": []}', plain
        streamed = oc.call(body, key="sk-test-0123456789012345678901234567890", stream=True, log=lambda *_: None)
        frame = json.loads(streamed.splitlines()[0][6:])
        assert frame["choices"][0]["delta"]["content"] == '{"ranges": []}', streamed
        assert "data: [DONE]" in streamed
    finally:
        oc.subprocess.run, oc.codex_complete = real_run, real_codex
        oc.os.environ.pop("RAWCUT_LLM", None)
    assert attempts["n"] == 2 and attempts["codex"] == 2, attempts


check("auto: one API request, then Codex answers (plain + stream)", auto_falls_to_codex)
check("billing_not_active is TERMINAL", lambda: raises(oc.OpenAIError, json.dumps(
    {"error": {"message": "Your account is not active", "code": "billing_not_active"}})))

print(f"\n{'FAILED: ' + ', '.join(fails) if fails else 'all pinned behaviours hold'}")
sys.exit(1 if fails else 0)
