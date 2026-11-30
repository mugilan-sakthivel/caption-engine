# Style-Learning Test Plan — 10 third-party AEP caption templates

*Compiled 2026-07-15 from 3 subagents: codebase trace + free-template hunt + premium-template hunt.*

## Where caption creation happens (the test path)

**Learning a style** — two entry points, same engine:
- CLI: `node engine/create_template.mjs "<aep>" --comp "<caption comp name>" --name <style>`
  (optional: `--seconds 8 --threshold 0.93 --max-iters 3 --audio <original video>`)
- Panel: **Learn Style** button (AEP path + comp name + style name → spawns the same CLI with defaults)

Pipeline: scan comp via `scan_template.jsx` (AE, osascript) → gpt-5.5 writes profile.json +
assembler.jsx + selftest pages → `selftest_prep.jsx` builds ground truth `CE_GT` → assembler
builds `CE_RECREATION` → aerender both → SSIM gate ≥0.93 → registered in `agent/templates.json`.

**Captioning a new video with the learned style:**
`node agent/caption.mjs run <video> --style <name>` → output.mp4 + editable .aep in `agent/runs/<ts>/`.

**Hard requirements for a third-party AEP to pass:**
1. A comp whose name EXACTLY matches `--comp` (open the AEP, copy the comp name from the Project panel).
2. Captions must be **raw text layers** in that comp — `selftest_prep.jsx` strips every
   non-text layer to build ground truth, so **precomposed captions → empty GT → refused**
   ("captions likely inside PRECOMPS — not yet supported"). This is the #1 disqualifier.
3. Captions must be visible in the first `--seconds` (default 8) of the comp.
4. Keyframed animators/expressions on text layers are fine (expected, even).

Needs: AE 2026 installed, `OPENAI_API_KEY` in `agent/.env` (+ `ELEVENLABS_API_KEY` for captioning runs).
Cost: a few cents to ~$1-2 per learn attempt (1–3 iterations). Already learned — don't redo:
akarshana, ephaphra, viral_new/viral_bj.

---

## The 10 templates to test (ordered: run free ones first)

### Free (verified)
| # | Template | Style | Link | Notes |
|---|---|---|---|---|
| 1 | **Enchanted Media — 20 Text Animations pack** | 20 styles: pop-in, flicker-on, slot-roll, kinetic pops | enchanted.media/downloads/text-animations-after-effects-free-templates/ | Explicitly "works off a single text layer" — best structural match. Free, no signup (Gumroad), credit requested. Multi-line text can break rigs. |
| 2 | **Enchanted Media — Typewriter + blinking cursor** | typewriter type-on, cursor variants | enchanted.media/downloads/free-typewriter-text-effect-with-blinking-cursor-after-effects-template/ | Raw text layer rig. Free w/ credit. |
| 3 | **Enchanted Media — Stomp Kinetic Typography** | punch/stomp words — closest free thing to viral punch-word energy | enchanted.media/downloads/stomp-kinetic-typography-free-after-effects-template/ | Verify per-word layers vs precomp after download. |
| 4 | **ElegantFlyer — Karaoke template** | karaoke word-highlight; ships 1080×1920 vertical version | elegantflyer.com/free-after-effects-templates/karaoke-after-effects-template/ | "Editable text layers" claimed; inspect highlight rig. CC2018+. |
| 5 | **AEGuys — Free Kinetic Typography** | fast word-by-word kinetic | aeguys.com/free-after-effects-templates/1028/free-kinetic-typography | .aep is 17KB = pure text rig, no assets. |
| 6 | **Motion Array — Free Pop Up Titles** | bouncy word pop-in | motionarray.com/after-effects-templates/free-pop-up-titles-25002/ | Free account needed. |

### Premium (buy in this order)
| # | Template | Style | Price | Link |
|---|---|---|---|---|
| 7 | **MotionMeister — Subtitle & Caption Text Animations** | word highlight, per-word color, gradient/glow/underline — modern viral reel style, native 1080×1920 | $19 | videohive.net/item/subtitle-caption-text-animations/60153529 |
| 8 | **MotionMeister — Captions Pro (Dynamic Highlighted)** | word-by-word highlight/underline emphasis (Hormozi-adjacent), 8 in-animations, auto-resize boxes | $29 | videohive.net/item/captions-pro/51006870 |
| 9 | **flikmotion — BOXD Subtitles** | Vice/AJ+-style self-expanding solid boxes, 6 variants — **698 sales, 5.0★** | $19 | videohive.net/item/subtitles/21379941 |
| 10 | **Karaoke Titles Toolkit** | true karaoke progressive fill, multiple styles — **935 sales** | $29 | videohive.net/item/karaoke-titles-toolkit/20382406 — use only the plugin-free styles (some need Trapcode) |

**Bulk option:** 1 month Envato Elements (~$17) unlocks the 126-item "text captions" AE category
(elements.envato.com/video-templates/text+captions/compatible-with-after-effects) including
MotionMeister's Subtitles Pro — cheapest way to build a wide test corpus.

**Skip:** VFXDownload/ShareAE "free" copies of paid templates (piracy). Motion Array subscription
(~$30/mo) — Elements covers it cheaper. Hormozi-style packs as .aep don't exist; that style lives
in paid scripts (POP Captions/AutoCaption) — the highlight mechanics in #7/#8 are the closest.

## Test procedure per template

```bash
# 1. Download, open in AE once, note the caption comp's exact name
# 2. Learn:
node engine/create_template.mjs "/path/to/Template.aep" \
  --comp "<exact comp name>" --name test_<slug>
# success = "✓ TEMPLATE VERIFIED" + entry in agent/templates.json (SSIM ≥ 0.93)
# expected failure mode on some: "captions likely inside PRECOMPS — not yet supported"
# 3. Caption a real video with it:
node agent/caption.mjs run "/path/to/test_video.mp4" --style test_<slug>
```

Track results in a table: template / comp name / learned? / SSIM / iterations / failure reason.
Precomp failures are DATA — they size the precomp-support roadmap item.
