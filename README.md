# Caption Engine

**Learn a video editor's caption style from one After Effects project, then auto-caption any new video in that exact style — and get back a real, editable `.aep`, not a flat MP4.**

Every other caption tool gives you *their* templates and exports dead pixels. Caption Engine reads *your* design out of an AEP the editor already made, reproduces it on new footage, and proves the match with a pixel diff before it ships. The output opens in After Effects with every text layer, keyframe, and animator intact, so the editor can still art-direct it.

It reproduced two real client caption styles on new video end to end — transcribe, compose, assemble, render, verify — at a measured **0.99+ SSIM** against the originals, in about **3 minutes per video** on an M2 Pro.

---

## What it does

You have an editor who captions every short the same way: a blur-in word style, a slide-up-and-invert style, a punch-word style. Recreating that by hand on each new video takes 30 to 60 minutes.

Caption Engine does it in two moves:

1. **Learn the style once.** Point it at one finished AEP (a project the editor already captioned). It scans every caption page in that comp, learns the grammar behind them — words per line, indent pattern, emphasis rules, exact easing and keyframe timing, color logic — and writes a template that a machine can drive. It then verifies the template against the original's own frames before trusting it.
2. **Caption any new video.** Drop in raw footage. It transcribes the speech, composes new caption pages that obey the learned style, builds them into After Effects, renders, and hands back both an HD MP4 and the editable `.aep`.

The style is not approximated. The engine that designed the captions (After Effects, playing the editor's own layers) is the engine that renders the new ones, so identity and motion are correct by construction. The only new pixels are the words.

---

## How it works

The design decision underneath everything: **never leave the exact representation.** The AEP already is a complete, machine-readable description of the design. So the engine parametrizes it and renders it with After Effects itself, instead of compressing it into a lossy schema and rebuilding it in another renderer. An LLM only answers the semantic questions it is actually good at (what are the words, when are they spoken, which word is the punch word, how do words group into pages). Everything visual is carried by the AEP untouched.

### Captioning a new video

```
  raw video ─┐
             ▼
  probe ──► measure scene ──► transcribe ──► compose ──► conform ──► assemble ──► render ──► verify
  ffprobe    luma + scene      ElevenLabs    LLM writes   audit +     ExtendScript  aerender   sample
             cuts (ffmpeg)     Scribe ASR    pages that    repair      into AE via   → MP4      frames
                               word times    obey profile  gate        osascript                + checks
```

The harness measures the facts (video dimensions, caption-zone luminance per second, shot changes) and hands them to the composer so decisions like "which color variant survives this bright shot" and "end this page on the cut" are grounded in the actual footage, not guessed. After the LLM composes the pages, a conformance gate audits them against the style's own law (words per page, emphasis rate, casing, the style's explicit "never" list) and repairs violations surgically before anything is built.

### Learning a style — the self-verification loop (the interesting part)

The original AEP renders its own caption pages. That is free, exact ground truth. So the template creator makes the model recreate the original's pages through the engine's own pipeline, renders both, and pixel-diffs them frame by frame. Fidelity becomes a number, not an opinion.

```mermaid
flowchart TD
    A[Scan the AEP caption comp<br/>every page, every keyframe] --> B[LLM writes the template<br/>profile.json + assembler.jsx + selftest pages]
    B --> C[Build the recreation in AE<br/>and render both comps]
    C --> D[Render the original's own pages<br/>ground truth]
    D --> E{SSIM pixel diff<br/>mean >= threshold?}
    C --> E
    E -->|pass| F[Register verified template]
    E -->|fail| G[Extract the worst-diff frame<br/>send both images back to the model]
    G --> B
```

The worst-scoring frame is extracted from both renders and fed back to the model as two images — "this is the original, this is your recreation at the same moment, diagnose the difference" — and it iterates until the diff clears the threshold. A ground-truth render that comes back visually empty is rejected rather than certified against nothing.

---

## Results

Four styles have been learned and passed the pixel-diff gate. Mean SSIM is measured over the verification window, 1.0 being pixel-identical.

| Style | What it is | Mean SSIM | Iterations to pass |
|---|---|---|---|
| Akarshana | blur-in captions | **0.9917** | 3 |
| Ephaphra | slide-up + glow/invert | **0.9991** | 1 |
| viral_bj | punch-word style | **1.0000** | 2 |
| viral_new | punch-word style | **0.9998** | 1 |

- **Speed:** about 3 minutes per short video on an M2 Pro, transcription through verified render.
- **Cost (measured):** a caption run is roughly $0.05–0.12 (compose + conformance + repair + ASR); learning a new style is roughly $0.25–0.60 (one to three creator iterations). Renders run on the local machine and are free. Rates are configurable in `agent/.env`.

---

## Architecture

```
agent/          The captioning CLI.
  caption.mjs     probe → measure → transcribe → compose → conform → assemble → render → verify
  templates.json  registry of learned styles → their profiles, assemblers, comps
  runs/           per-run artifacts (transcript, pages, logs, sampled frames, cost)

engine/         The style-learning system.
  create_template.mjs   scans an AEP, has the model write the template, self-verifies by SSIM
  primitives.jsxinc     the CE.* ExtendScript library — battle-tested AE helpers assemblers compose from
  TEMPLATE_GUIDE.md     the contract the creator model must follow (copy, don't rebuild; learn from ALL pages)
  scan/prep/nest JSX    the AE-side scripts for scanning, ground-truth prep, in-place nesting

panel/          After Effects CEP extension (CSXS).
  index.html            Learn Style · caption the selected layer live · generate from a file · render
  CSXS/manifest.xml     panel manifest (AEFT host)

templates_ai/   Learned templates, one folder per style: profile.json, generated assembler.jsx,
                self-test pages, SSIM log, and the pass/fail report.

intro/ · ephaphra/ · spike2/   Earlier hand-built spikes the current engine grew out of.
```

**Two pieces, cleanly split:**

- **The harness (deterministic, no AI):** ffmpeg / ffprobe, ElevenLabs Scribe transcription, the After Effects bridge (osascript + ExtendScript RPC, then `aerender`), layout measurement via `sourceRectAtTime`, the SSIM pixel diff, retry and timeout handling, and the AE gotcha armor learned the hard way (modal-dialog guards, `\r` log handling, copy-layers-by-name, close-before-open).
- **The AI:** transcript into pages in the template's grammar, emphasis and variant selection, template-profile authoring, and failure diagnosis (reading the worst-diff frame and deciding what to fix). The composer runs on a pluggable model — `gpt-5.5` via the Vercel AI SDK by default, or Claude via `claude -p`. Every AI decision lands in editable JSON (`pages.json`, `profile.json`) so a wrong call is a 10-second fix, not a re-edit.

The panel is the primary surface: scripts run in-process (no AppleEvents fragility) and inherit the user's own AE license and render queue. It can build captions straight into the open project's timeline as an editable `CAPTIONS` layer, so the editor tweaks natively.

---

## Quickstart

This is honest about its dependencies. It drives a real After Effects install; it is not a hosted service.

**Requirements**

- macOS with **Adobe After Effects 2026** installed (the CLI targets `/Applications/Adobe After Effects 2026`).
- Node.js 18+ and `ffmpeg` / `ffprobe` (`brew install ffmpeg`).
- An **ElevenLabs API key** (Scribe transcription) and an **OpenAI API key** (composition), in `agent/.env`.

**Set up**

```bash
cd agent
npm install
# create agent/.env with your keys:
#   ELEVENLABS_API_KEY=...
#   OPENAI_API_KEY=...
# optional cost-meter rates: GPT_IN_PER_M, GPT_OUT_PER_M, SCRIBE_PER_HOUR
```

**Learn a style from an AEP**

```bash
node engine/create_template.mjs "/path/to/StyledCaptions.aep" \
  --comp "subtitles - akarshana" --name my_style
# scans the comp, writes the template, self-verifies by SSIM,
# and registers it on pass
```

**Caption a new video in that style**

```bash
cd agent
node caption.mjs run /path/to/raw.mp4 --style my_style
# → runs/<timestamp>/output.mp4  and  the editable .aep
```

Or install the CEP panel and drive it from inside After Effects: **Learn Style**, **caption THIS COMP as edited**, **generate from a file**, **render**, **RAW CUT this comp**.

**Caption an edited comp (comp mode)**

```bash
cd agent
node caption.mjs run --from-comp "Comp 1" --style my_style
```

Comp mode captions the composition *as edited*: the harness renders the comp's own
audio through the open project's render queue (audio-only output module — seconds, no
frames drawn, no save needed) and measures picture signals (caption-zone luminance,
shot changes) from the source files via the comp's layer map, remapped into comp time.
Captions land at the top of the same comp. Transcribing the raw source file instead of
the edit — retakes, wrong clock — is a class of bug this mode removes entirely.

---

## Raw Cut

The second engine in this repo (`rawcut/`): point it at a comp full of raw talking-head
clips and get back **"RAW CUT - \<comp\>"** — story-ordered, retakes gone, dead air gone,
joined at a measured editor's tightness, with a labeled marker at every cut. One button
in the panel (**✂️ RAW CUT this comp**) or:

```bash
rawcut/venv/bin/python3 rawcut/run.py "Comp 2"
# scan → transcribe → gpt-5.5 story pass → cut engine → verified build (~3-6¢)
```

The pipeline: Silero VAD speech maps (never dB thresholds, never transcript times),
word-gap flow cuts, energy-envelope drag trimming, fragment/exact/semantic retake
removal (the semantic pass is a gpt-5.5 call that catches *paraphrased* superseded
takes), then a self-correcting verify loop that assembles the cut audio and interrogates
the result until a pass finds nothing. The editor's cutting profile is *measured from
their finished videos*, not asked for.

Setup: `python3 -m venv rawcut/venv && rawcut/venv/bin/pip install numpy silero-vad
onnxruntime torch torchaudio`.

The full doctrine — every rule, the failure that created it, the verification laws
(including why ASR hallucinates on tight cuts and what to trust instead) — lives in
**`rawcut/RAWCUT_GUIDE.md`**. The equivalent for style learning is
**`engine/TEMPLATE_GUIDE.md`**. And **`ARCHITECTURE.md`** tells the whole story: how
the architecture evolved, every mistake that forced a pivot, and the meta-learnings
shared by both engines.

---

## Status

**Working lab / advanced prototype.** The full loop runs end to end and is dogfooded on real client styles — style learning, self-verification, captioning (file mode and comp mode), the raw-cut engine, the conformance gate with auto-repair, cost metering, and the CEP panel all work today. It is not yet a packaged product, and it currently supports raw text-layer caption comps (precomposed captions are on the roadmap).

**Roadmap** (from `PLAN.md`, briefly):

- **Frame-level VISION audit** — judge what ships by pixels, not just the pages data, with sampled renders checked against the profile for placement, collisions, and blur states.
- **Precomp-caption support** — handle editors who precompose their captions, unlocking a large class of real templates.
- **Face/subject-aware placement** — learn caption position relative to the subject so text avoids faces.
- **Feedback-to-profile** — a reviewer's correction ("too many words", "wrong emphasis") is appended to the profile so taste converges per style with use. This is "learns the editor's taste" in its final form.
- **Cloud lane** — a BYO render worker (an agency's own Mac + AE license) and, for hot templates only, diff-verified ports to an open renderer for serverless scale.

---

Built by **Mugilan Sakthivel** · [mugilans.in](https://mugilans.in)
