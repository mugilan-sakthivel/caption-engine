#!/usr/bin/env python3
"""One transcription entry point for the raw-cut pipeline, built to never fail silently.

    from asr import transcribe
    d = transcribe("/path/clip.mov", out_json="audio/clip.json")

Engine order:
  1. ElevenLabs Scribe in 30s chunks (>=40s single-shot silently truncates — measured
     2026-07-22: 170s->41s, 60s->24s, 30s->full) — skipped cleanly on quota/auth errors.
  2. Local mlx-whisper (large-v3-turbo) — no credits, no network, no truncation.

Every result is COVERAGE-CHECKED against the real media duration before it is accepted;
a transcript whose last word ends far short of the audio is treated as a failure, not a
success. Output is Scribe-shaped either way:
    {"words":[{"text","start","end","type":"word"}], "text": "...", "engine": "..."}
"""
import json, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
os.environ["PATH"] = os.environ.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin"

# full large-v3, NOT turbo: turbo's distillation wrecks Tamil/Tanglish (garbled
# phonetic output, rep-loops into French/Korean on cut audio; A/B'd 2026-07-23)
WHISPER_MODEL = "mlx-community/whisper-large-v3-mlx"

# per-language decoder anchors: a short initial_prompt in the target script keeps
# whisper from sliding into English translation or repetition collapse on
# code-switched audio (A/B'd 2026-07-25: without -> "execution"x40, with -> clean
# Tanglish, stable across trials). Chunked mode re-seeds EVERY chunk.
ANCHORS = {"ta": "தமிழ்ல பேசுறாங்க. Tanglish transcription:"}
CHUNK = 30.0          # Scribe truncates beyond this; 30s chunks measured safe
MIN_COVERAGE = 0.80   # last-word-end must reach this fraction of (trailing-silence-trimmed) duration


def media_duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                        "-of", "csv=p=0", path], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def _speech_end(path):
    """Last second with audible signal (so trailing silence doesn't fail coverage)."""
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", path, "-af",
                        "silencedetect=noise=-35dB:d=1.0", "-f", "null", "-"],
                       capture_output=True, text=True)
    dur = media_duration(path)
    starts = re.findall(r"silence_start: ([\d.]+)", r.stderr)
    ends = re.findall(r"silence_end: ([\d.]+)", r.stderr)
    # ffmpeg's silencedetect flushes a SYNTHETIC silence_end at EOF even when the
    # silence never actually resumes into speech — measured on a real clip (a
    # trailing silence run to true EOF still printed "silence_end: <dur-0.05>"),
    # confirmed on a synthetic 2s-tone+3s-true-silence file (silence_end==dur
    # exactly). So "ends has one fewer than starts" never fires for the EOF case
    # it was meant to catch. Instead: silence is running to EOF whenever its
    # reported end lands within one frame-ish of the real duration.
    EOF_SLACK_SEC = 0.15
    if starts and (len(ends) < len(starts) or dur - float(ends[-1]) <= EOF_SLACK_SEC):
        return float(starts[-1])
    return dur


def coverage_ok(words, path, min_coverage=MIN_COVERAGE):
    """True if the transcript plausibly covers the clip's speech."""
    end = _speech_end(path)
    if end < 2.0:
        return True                      # sub-2s clip: anything (even 0 words) is plausible
    if not words:
        return end < 4.0                 # >4s of audible signal with zero words = suspicious
    return words[-1]["end"] >= min_coverage * end


def _elevenlabs_key():
    try:
        m = re.search(r"ELEVENLABS_API_KEY=(\S+)", open(f"{ROOT}/agent/.env").read())
        return m.group(1) if m else None
    except OSError:
        return None


def _scribe(path, key):
    """Chunked Scribe. Returns words or None on any hard failure (quota, auth, network)."""
    dur = media_duration(path)
    n = max(1, int(dur // CHUNK) + (1 if dur % CHUNK > 0.2 else 0))
    words = []
    with tempfile.TemporaryDirectory() as td:
        for i in range(n):
            off = i * CHUNK
            mp3 = f"{td}/chunk{i}.mp3"
            fr = subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(off), "-t", str(CHUNK),
                                 "-i", path, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "128k", mp3],
                                capture_output=True, text=True)
            if fr.returncode != 0 or not os.path.exists(mp3) or os.path.getsize(mp3) == 0:
                return None
            d = None
            for att in range(3):  # transient 429/5xx on one chunk shouldn't dump the file
                r = subprocess.run(["curl", "-s", "--max-time", "120", "-X", "POST",
                                    "https://api.elevenlabs.io/v1/speech-to-text",
                                    "-H", f"xi-api-key: {key}", "-F", "model_id=scribe_v1",
                                    "-F", f"file=@{mp3}", "-F", "timestamps_granularity=word"],
                                   capture_output=True, text=True)
                try:
                    d = json.loads(r.stdout)
                except ValueError:
                    d = None
                if d and "words" in d:
                    break
                msg = (r.stdout or "")[:120]
                if "quota_exceeded" in msg:
                    print(f"[asr] scribe out of credits: {msg}", file=sys.stderr)
                    return None                     # no point retrying quota
                print(f"[asr] scribe chunk {i} attempt {att+1} refused: {msg}", file=sys.stderr)
                _t = __import__("time"); _t.sleep(3 * (att + 1))
            if not d or "words" not in d:
                return None
            for w in d["words"]:
                if w.get("type") == "word":
                    words.append({"text": w["text"], "start": round(w["start"] + off, 3),
                                  "end": round(w["end"] + off, 3), "type": "word"})
    return words


def detect_lang(text, block=("஀", "௿"), code="ta"):
    """'ta' when the text is meaningfully Tamil-script, else None (auto-detect)."""
    if not text:
        return None
    n = sum(1 for ch in text if block[0] <= ch <= block[1])
    return code if n > len(text) * 0.15 else None


def _prep_wav(path):
    """16k mono, high-passed and loudness-normalized — quiet/roomy recordings are
    a prime trigger for whisper decoding collapse."""
    wav = tempfile.NamedTemporaryFile(suffix=".wav", delete=False).name
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", path, "-vn", "-ac", "1",
                        "-ar", "16000", "-af", "highpass=f=80,loudnorm=I=-20:TP=-2",
                        wav], capture_output=True, text=True)
    return wav if r.returncode == 0 and os.path.getsize(wav) > 0 else path


def _degenerate(words, path):
    """Detect whisper decoding collapse: absurdly sparse output on real speech,
    one token dominating (globally OR inside any 20s window — long files collapse
    locally and look fine in aggregate), or a syllable-loop monster word."""
    from collections import Counter
    end = _speech_end(path)
    if not words:
        return "no words on speechful audio" if end > 8 else None
    if any(len(w["text"]) > 40 for w in words):
        return "syllable-loop word"
    toks = [(re.sub(r"\W", "", w["text"].lower()), w["start"]) for w in words]
    toks = [(t, s) for t, s in toks if t]
    if toks:
        t, n = Counter(t for t, _ in toks).most_common(1)[0]
        if n >= 6 and n / len(toks) > 0.4:
            return f"repetition collapse ('{t}' x{n})"
        win = 20.0
        w0 = 0.0
        while w0 < toks[-1][1]:
            wt = [t for t, s in toks if w0 <= s < w0 + win]
            if len(wt) >= 8:
                t, n = Counter(wt).most_common(1)[0]
                if n / len(wt) > 0.5:
                    return f"local repetition collapse ('{t}' x{n} in window @{w0:.0f}s)"
            w0 += win
    if end > 8 and len(words) / end < 0.4:
        return f"sparse output ({len(words)} words for {end:.0f}s of speech)"
    return None


def _clean_collapse(words):
    """Salvage a mostly-good transcript: drop syllable-loop monster words and cap
    identical adjacent tokens at 2 (real speech repeats, collapse repeats 10x)."""
    out, prev, run = [], None, 0
    for w in words:
        if len(w["text"]) > 40:
            continue
        t = re.sub(r"\W", "", w["text"].lower())
        if t and t == prev:
            run += 1
            if run >= 2:
                continue
        else:
            run = 0
        prev = t
        out.append(w)
    return out


def _language_probe(wav):
    """Detect the spoken language from a 12s slice at 25% in (past any silent
    lead-in). Cheap; lets us pick the right decoder anchor automatically."""
    import mlx_whisper
    dur = media_duration(wav)
    off = max(0.0, dur * 0.25)
    probe = tempfile.NamedTemporaryFile(suffix=".wav", delete=False).name
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(off), "-t", "12",
                    "-i", wav, "-ac", "1", "-ar", "16000", probe], capture_output=True)
    try:
        d = mlx_whisper.transcribe(probe, path_or_hf_repo=WHISPER_MODEL,
                                   condition_on_previous_text=False)
        return d.get("language")
    except Exception:
        return None
    finally:
        try: os.remove(probe)
        except OSError: pass


def _decode(path, language, temperature=None, prompt=None):
    import mlx_whisper
    kw = {}
    if temperature is not None:
        kw["temperature"] = temperature
    try:
        d = mlx_whisper.transcribe(path, path_or_hf_repo=WHISPER_MODEL, word_timestamps=True,
                                   language=language, condition_on_previous_text=False,
                                   initial_prompt=prompt, **kw)
    except Exception as e:
        # Metal compiler service can die under load ("Broken pipe") — a decode
        # failure is an engine failure, never a crash for the caller
        print(f"[asr] whisper decode failed ({str(e)[:90]})", file=sys.stderr)
        return []
    words = []
    for seg in d.get("segments", []):
        for w in seg.get("words", []):
            t = w["word"].strip()
            if t:
                words.append({"text": t, "start": round(float(w["start"]), 3),
                              "end": round(float(w["end"]), 3), "type": "word"})
    if prompt and words:
        # whisper sometimes echoes the prompt into the output head — strip it
        anchor_toks = {re.sub(r"\W", "", x.lower()) for x in prompt.split()}
        while words and re.sub(r"\W", "", words[0]["text"].lower()) in anchor_toks:
            words.pop(0)
    return words


def _chunk_bad(words, dur):
    """Is one chunk's decode degenerate? (continuous speech expected)"""
    if dur > 6 and len(words) < 0.35 * dur:
        return True
    if any(len(w["text"]) > 40 for w in words):
        return True
    toks = [re.sub(r"\W", "", w["text"].lower()) for w in words]
    toks = [t for t in toks if t]
    if len(toks) >= 8:
        from collections import Counter
        _, n = Counter(toks).most_common(1)[0]
        if n / len(toks) > 0.5:
            return True
    return False


def _whisper_chunked(path, language=None, chunk=30.0):
    """Chunked whisper with PER-CHUNK best-of decoding. No single setting wins
    globally (A/B'd 2026-07-25: the ta anchor rescues some windows and poisons
    others with prompt-echo + early EOS; plain temp-0 is the inverse), so each
    chunk tries: plain temp-0 -> anchored temp-0 -> default temperature ladder,
    accepting the first non-degenerate result."""
    dur = media_duration(path)
    n = max(1, int(dur // chunk) + (1 if dur % chunk > 0.2 else 0))
    anchor = ANCHORS.get(language)
    words = []
    with tempfile.TemporaryDirectory() as td:
        for i in range(n):
            off = i * chunk
            seg = f"{td}/w{i}.wav"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(off), "-t", str(chunk),
                            "-i", path, "-ac", "1", "-ar", "16000", seg], capture_output=True)
            seg_dur = min(chunk, dur - off)
            cands = []
            got = None
            for temp, prompt in ((0.0, None), (0.0, anchor), (None, anchor)):
                ws = _decode(seg, language, temperature=temp, prompt=prompt)
                if not _chunk_bad(ws, seg_dur):
                    got = ws
                    break
                cands.append(ws)
            if got is None:
                got = _clean_collapse(max(cands, key=len))
                print(f"[asr] chunk @{off:.0f}s degenerate on every setting — "
                      f"kept best-cleaned ({len(got)} words)", file=sys.stderr)
            for w in got:
                words.append({"text": w["text"], "start": round(w["start"] + off, 3),
                              "end": round(w["end"] + off, 3), "type": "word"})
    return words


def _whisper_raw(path, language=None):
    import mlx_whisper
    # condition_on_previous_text=False: on tightly-cut assembled audio the
    # autoregressive context sends whisper into repetition loops (observed: 180x
    # "partout" in French on a Tamil cut). Costs a little cross-window coherence,
    # buys immunity from hallucination spirals — we only need words + timestamps.
    d = mlx_whisper.transcribe(path, path_or_hf_repo=WHISPER_MODEL, word_timestamps=True,
                               language=language, condition_on_previous_text=False,
                               initial_prompt=ANCHORS.get(language))
    words = []
    for seg in d.get("segments", []):
        for w in seg.get("words", []):
            t = w["word"].strip()
            if t:
                words.append({"text": t, "start": round(float(w["start"]), 3),
                              "end": round(float(w["end"]), 3), "type": "word"})
    return words


def transcribe(path, out_json=None, language=None, allow_whisper=True):
    """Transcribe with fallback + coverage gate. Never returns a silently-truncated
    transcript. language: ISO code to pin whisper (None = auto-detect).
    allow_whisper=False: Scribe-or-nothing — local whisper loads a 3GB model onto
    Metal, which alongside an open After Effects has frozen the whole machine
    (WindowServer watchdog reset, 2026-07-25). Verify passes use this."""
    attempts = []
    key = _elevenlabs_key()
    # tracks WHY scribe didn't produce a usable transcript, so the final error
    # names the actual cause instead of always pointing at the account — a
    # reachable Scribe that answered but under-covered the clip is an audio
    # problem, not a quota/auth problem, and telling the user to check
    # credits when the key is fine sends them chasing the wrong thing.
    scribe_status = "no key configured"
    if key:
        words = _scribe(path, key)
        if words is not None:
            # 0 words from a REACHABLE Scribe = a speechless clip (b-roll, room
            # tone), not a truncated transcript — the coverage gate guards
            # truncation, which requires words that stop early
            if not words or coverage_ok(words, path):
                return _finish(words, "scribe-30s", out_json)
            attempts.append(("scribe-30s", words))
            scribe_status = "coverage shortfall"
            print(f"[asr] scribe coverage FAILED for {os.path.basename(path)} "
                  f"(last word {words[-1]['end'] if words else 0:.1f}s) — falling back to whisper",
                  file=sys.stderr)
        else:
            scribe_status = "unreachable (quota/auth/network)"
            print(f"[asr] scribe unavailable (quota/auth/network) — using local whisper",
                  file=sys.stderr)
    # local whisper is OPT-IN (RAWCUT_LOCAL_ASR=1): loading a 3GB model onto Metal
    # next to After Effects froze this 16GB machine. Scribe is the engine; when it
    # is unavailable the job should stop with an actionable error, not melt the Mac.
    if not allow_whisper or os.environ.get("RAWCUT_LOCAL_ASR") != "1":
        best = max(attempts, key=lambda a: len(a[1]))[1] if attempts else []
        if scribe_status == "unreachable (quota/auth/network)":
            hint = "check ElevenLabs credits/auth"
        elif scribe_status == "coverage shortfall":
            hint = "Scribe answered but didn't hear the whole clip — check the CLIP'S AUDIO, not the account"
        else:
            hint = "set ELEVENLABS_API_KEY in agent/.env"
        print(f"[asr] Scribe {scribe_status} and local whisper is disabled "
              f"(set RAWCUT_LOCAL_ASR=1 to enable the fallback) — {hint}",
              file=sys.stderr)
        return _finish(best, "PARTIAL-scribe-only" if best else "none", out_json)
    wav = _prep_wav(path)
    if language is None:
        language = _language_probe(wav)
        if language:
            print(f"[asr] detected language: {language}", file=sys.stderr)
    # everything goes through per-chunk best-of decoding — a short file is just
    # one chunk; long files get a fresh context every 30s (immune to drift)
    words = _whisper_chunked(wav, language)
    reason = _degenerate(words, path)
    if reason:
        print(f"[asr] whisper collapsed on {os.path.basename(path)} ({reason}) — "
              f"retrying in 20s chunks", file=sys.stderr)
        chunked = _whisper_chunked(wav, language, chunk=20.0)
        if len(chunked) > len(words) and not _degenerate(chunked, path):
            words = chunked
            if wav != path:
                os.remove(wav)
            if coverage_ok(words, path):
                return _finish(words, "whisper-local-chunked", out_json)
            attempts.append(("whisper-local-chunked", words))
        else:
            if wav != path:
                os.remove(wav)
            # salvage: strip the collapse artifacts and keep the better candidate
            cleaned = max((_clean_collapse(words), _clean_collapse(chunked)), key=len)
            if cleaned and not _degenerate(cleaned, path) and coverage_ok(cleaned, path):
                print(f"[asr] salvaged {os.path.basename(path)}: "
                      f"{len(cleaned)} words after collapse cleanup", file=sys.stderr)
                return _finish(cleaned, "whisper-local-cleaned", out_json)
            words = max([words, chunked, cleaned], key=len)
            print(f"[asr] WARNING: whisper output degenerate on "
                  f"{os.path.basename(path)} even after chunked retry", file=sys.stderr)
            return _finish(words, "PARTIAL-degenerate", out_json)
    else:
        if wav != path:
            os.remove(wav)
        if coverage_ok(words, path):
            return _finish(words, "whisper-local", out_json)
        attempts.append(("whisper-local", words))
    # neither passed: keep the one that got furthest rather than dying with nothing,
    # but shout about it — the caller sees engine="PARTIAL-..." and can gate on it.
    eng, words = max(attempts, key=lambda a: a[1][-1]["end"] if a[1] else 0)
    print(f"[asr] WARNING: no engine reached {int(MIN_COVERAGE*100)}% coverage on "
          f"{os.path.basename(path)}; best was {eng}", file=sys.stderr)
    return _finish(words, f"PARTIAL-{eng}", out_json)


def _finish(words, engine, out_json):
    d = {"words": words, "text": " ".join(w["text"] for w in words), "engine": engine}
    if out_json:
        json.dump(d, open(out_json, "w"), ensure_ascii=False)
    return d


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("usage: asr.py <media> [out.json]"); sys.exit(1)
    d = transcribe(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    print(f"{d['engine']}: {len(d['words'])} words, "
          f"last ends {d['words'][-1]['end'] if d['words'] else 0:.1f}s")
