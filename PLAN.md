# Caption Engine — Plan (v2, AE-native architecture)

**Goal in one line:** designer-grade caption designs (multi-word layouts, per-word
animations, exact fonts/easing) get applied to a new video — Tamil speech →
English captions — with **100% visual fidelity** and perfect timing, in minutes.

**v1 of this plan is superseded.** v1 proposed: extract a style into our own JSON
schema, recreate it in Remotion. Mugilan already tried the equivalent (AEP → JSON →
AI recreates) and it fails on complex designs. v2 keeps v1's Stages A/B
(transcription, translation+retiming — those were right) and replaces the
extraction/recreation half entirely.

---

## 1. Why the "learn the design and recreate it" approach cannot reach 100%

The attempted pipeline was:

```
AEP ──(compress into our JSON)──► style description ──(AI recreates)──► new renderer
        LOSSY STEP 1                                     LOSSY STEP 2
```

- **Loss 1:** an AE composition holds bezier easing curves, anchor points, stagger
  offsets, per-character text animators, blend modes, motion blur settings. Any
  hand-designed JSON schema keeps a subset and silently drops the rest. The dropped
  10% is exactly what makes a design feel "designed."
- **Loss 2:** AI regenerating a layout from a description is open-loop — nothing
  measures the output against the original, so errors don't get corrected, they
  accumulate. Complex pages (2 small words in a row + 1 big word below, each with
  its own entrance) come out "80% similar," and 80% reads as *wrong* to any editor.

**Conclusion (the load-bearing decision of v2):** never leave the exact
representation. The AEP **is** a complete machine-readable description of the design.
Don't learn it and rebuild it — **parametrize it and render it with After Effects
itself.** Fidelity is 100% *by construction*, because the engine that defined the
design is the engine rendering it.

This isn't a novel bet — it's the established industry pattern for data-driven motion
graphics: **nexrender** (open source), **Templater by Dataclay**, **Plainly** are all
"AEP as template + data in + aerender out" businesses. We're building that pattern,
specialized for captions, with AI doing the part those tools leave to humans.

---

## 2. The new division of labor

```
DESIGN (human, once per style)          CONTENT (AI, per video)
────────────────────────────────        ─────────────────────────────
After Effects composition               timed English words
  - layout slots (text layers)            - from Tamil ASR + LLM translate/retime
  - all animation as keyframes          slot mapping
  - variants per word-count               - which word → which slot, which page
                                          - emphasis word → the "big word" slot
            └────────────┬──────────────────┘
                         ▼
              HARNESS (deterministic)
              instantiate template per caption page,
              inject text + retime, render via aerender/nexrender,
              verify output, deliver HD video
```

The AI never touches visual design. It only answers semantic questions it's actually
good at: *what are the words, when are they spoken, which word is the punch word,
how do words group into pages, which template variant fits this page.* Everything
visual is carried by the AEP untouched.

## 3. How a template works (the designer contract)

A caption style = one AEP containing **page compositions**, one per layout variant:

```
CaptionStyle_Punch.aep
├── page_1w      (one big centered word)
├── page_2w      (two words in a row)
├── page_2w+big  (2 small words top row, 1 big word bottom)  ← Mugilan's example
├── page_3w
└── ...
```

Rules each page comp follows (this contract is what makes automation possible):

1. **Slots are named text layers**: `WORD_1`, `WORD_2`, `WORD_BIG`. The harness sets
   `sourceText` on them and nothing else. Font, size, position, animators — all
   designer-owned, never touched.
2. **Per-slot reveal timing is marker- or expression-driven.** Two workable
   mechanics (Spike #2 picks the winner):
   - **Data-driven expressions:** the comp imports `words.json` as footage; each
     slot's animation start reads its time from the data (AE's native data-driven
     animation). Per video, we swap one JSON file — the AEP is never even edited.
   - **Layer retiming via script/nexrender:** intro keyframes stay fixed relative to
     layer in-point; harness shifts each slot layer's in-point to its word's
     timestamp. Standard nexrender territory.
3. **Elastic hold:** entrance animation is fixed-length, the hold stretches to the
   page's duration, exit (if any) is anchored to out-point.
4. **Everything else is free.** Designer can use any effect AE has — it renders in
   AE, so it all just works. That is the whole point.

Variable word counts are handled by the variant set, not by code trying to reflow a
layout (that's the trap v1 fell into). An LLM chooses the variant per page: "these 3
words = 2 filler + 1 emphasis → use `page_2w+big`, emphasis word in `WORD_BIG`."

## 4. Pipeline end to end (with the running example)

Tamil: *"வெற்றி என்பது ஒரே நாளில் வருவதில்லை"* (0.0–2.1s)

- **Stage A — Transcribe** (unchanged from v1): WhisperX vs ElevenLabs Scribe, word
  timestamps, chosen by testing on real clips. → timed Tamil words.
- **Stage B — Translate + retime + direct** (v1's Stage B, plus one new duty):
  LLM produces `SUCCESS / doesn't come / in ONE DAY` with timestamps
  (phrase-anchored distribution), **and now also**: groups words into pages, tags
  emphasis, and picks a template variant per page:
  ```json
  { "page": 2, "template": "page_2w+big", "t": [1.30, 2.10],
    "slots": { "WORD_1": {"text": "in",  "at": 1.30},
               "WORD_2": {"text": "ONE", "at": 1.50},
               "WORD_BIG":{"text": "DAY", "at": 1.80} } }
  ```
- **Stage C — Instantiate & render:** harness (nexrender job or ExtendScript)
  places each page comp on the main timeline at its `t`, injects slot data,
  renders via **aerender** at full res. Output: HD video with captions burned in,
  or a transparent-alpha caption layer to overlay.
- **Stage D — Verify (the harness half of "AI + harness"):** automated checks
  before delivery — every word present (OCR spot-check on sampled frames), page
  timings match the JSON, no overflowing text in slots (bounding-box check via
  script), render completed without missing-font/footage warnings. Fail → fix →
  re-render, capped iterations.

## 5. Where design happens & what we build (his question: "Adobe extension or what?")

**Design stays in After Effects. We do not build a design tool.** Editors already
design captions in AE; an AEP is the richest possible input; and any design surface
we build would be a worse AE. What we build is the machine around it:

- **Phase-1 form: a CLI/local pipeline** (nexrender-based). Input: raw video +
  chosen template. Output: finished video. No UI. Proves everything.
- **Phase-2 form: a small AE panel (CEP/UXP extension)** — but its job is *template
  authoring support*, not design: validates the contract (slots named right,
  variants present, timing mechanic wired), packages the AEP + fonts + a manifest
  into a `template.zip`, and test-renders one page. This is the "upload an AEP"
  moment: designers export a validated template package.
- **Phase-3 form: a simple web/desktop front** for the *editing* workflow: drop
  video → pick template → preview pages → export. Render farm = the local machine
  first; a headless nexrender worker later if it ever needs to scale.

**Costs of this path, stated honestly:** requires an AE license on the render
machine; aerender is slower than lightweight renderers (a 60s 1080×1920 short =
roughly a few minutes, template-dependent); AE automation has sharp edges (fonts
must be installed, footage paths must resolve — the manifest + validator exist
precisely to kill these). These are the prices of 100%, and they're payable.

## 6. The speed path later — AI recreation done right (closed-loop)

Once a template is stable and heavily used, a faster engine (Lottie/skottie or
Remotion) can be worth it. The v1 mistake was open-loop recreation. The correct
method, if/when we do this:

1. Render ground truth via AE for a fixed test word-set.
2. AI ports the template to the fast engine.
3. **Pixel-diff harness:** render both, compare frame-by-frame (SSIM/perceptual
   diff), feed the worst-diff frames back to the AI, iterate until diff < threshold.
4. Only a template that passes the diff gate ever replaces its AE original.

Closed-loop with ground truth is the only way "AI recreates the design" converges.
This is an optimization phase — explicitly **not** on the critical path.

Related note: Bodymovin/Lottie export from AE is exact for *some* feature subset,
but AE text animators — the heart of caption design — export poorly. That's why
Lottie is a later optimization target, not the primary renderer.

## 7. Hard problems, re-ranked for v2

| # | Problem | Risk | Plan |
|---|---------|------|------|
| 1 | Tamil word-level timestamps | High (unchanged) | Spike #1: WhisperX vs Scribe on real clips; fallback = phrase-anchored distribution |
| 2 | Per-slot retiming mechanics in AE | Medium — the make-or-break of v2 | Spike #2: build ONE `page_2w+big` comp, drive it via data-JSON and via nexrender layer-shifting; pick whichever is robust |
| 3 | Template contract ergonomics | Medium — if the contract annoys designers, templates don't get made | Contract = naming + one timing convention only; validator panel gives instant feedback |
| 4 | Translation retiming | Medium (unchanged) | Phrase-anchored; ±100ms word slack invisible |
| 5 | aerender speed/automation edges | Low-Med | nexrender (battle-tested), font/footage manifest, render-log verification |
| 6 | Variant coverage (pages the variant set can't express) | Low | LLM falls back to nearest variant; report gaps so designer adds a variant once |

Dropped from v1's list: animation reverse-engineering and font matching — **gone
entirely**, because we no longer reconstruct anything. That's the payoff of v2.

## 8. Build order

- **Spike #1 (unchanged):** Tamil clip → timed English words. Kills risk #1.
- **Spike #2 (new, the v2 bet):** hand-build one `page_2w+big` template comp; drive
  text + timing from JSON via nexrender/aerender, headless, on the M2. Exit test: a
  15s video where that layout fires 4 times with different words at exact
  timestamps, pixel-identical to the designed look.
- **Phase 1:** full pipeline CLI = Spike1 + Spike2 glued + LLM page/variant/slot
  mapping + Stage D verification. Exit: raw Tamil clip in → finished HD short out,
  one command, one real template.
- **Phase 2:** template contract doc + validator/packager panel; port Mugilan's
  existing AEP designs into the contract (this is where his real styles come in).
- **Phase 3:** editing front-end + template library + (only if needed) render
  worker; closed-loop fast-engine port (§6) only for hot templates.

## 9. Who guarantees what (word identity, screen safety, exactness)

Three concerns, three owners — none of them "AI learns the pattern":

**Word identification (which word, exactly when).** Owned by **audio alignment, not
AI vision.** The ASR measures each Tamil word's start/end directly from the audio
waveform (forced alignment — signal processing, not guessing). The LLM then maps
English words onto those measured Tamil times per phrase. So per-word timing comes
from the audio itself; the LLM only decides language, never invents time.

**Never out of frame, never overlapping.** Owned by the **template contract + the
harness**, in three layers:
1. *Design time (once per template):* slot positions are fixed by the designer's
   keyframes and must sit inside a title-safe margin — the validator panel checks
   this when the template is packaged. Words can't wander, because nothing in the
   pipeline ever moves a layer; positions aren't a variable.
2. *Pre-render (per page):* the only thing that CAN break a layout is text length
   ("DAY" fits where "EXTRAORDINARY" doesn't). Before rendering, the harness
   measures each slot's rendered text box inside AE (`sourceRectAtTime` — exact
   pixel geometry, not estimation) and checks (a) inside safe area, (b) no
   intersection between slot rects. On failure, deterministic fallbacks in order:
   designer-approved auto-shrink within a min size → switch to a roomier variant →
   ask the LLM to re-chunk the page into fewer words. All code, no eyesight.
3. *Post-render verify:* OCR spot-check on sampled frames confirms every word is
   visible and legible before delivery.

**Exact recreation, every frame, every pattern.** Owned by **After Effects itself.**
Each frame of a caption page is computed by AE playing the designer's own keyframes
— frame 37 of `page_2w+big` renders exactly as the designer built it, because it is
literally the designer's comp. Nothing learns patterns; nothing reconstructs frames.
The only new pixels are the letters, and they render with the designer's font, size,
and animators. "Different pattern each page" is handled by the variant set + the
LLM picking which variant — a small discrete choice that's easy to check, not a
layout the AI has to imagine.

Division of labor in one table:

| Concern | Owner |
|---|---|
| How every pixel looks & moves | Designer's AEP, rendered by AE |
| When each word is spoken | ASR forced alignment (audio) |
| What the English words are, pages, emphasis, variant choice | LLM |
| Fit, safe-area, overlap, timing injection, render, verify | Harness (deterministic code) |

## 10. Open questions for Mugilan

1. The existing AEP you experimented with — share it; it becomes Spike #2's real
   test case (better than a synthetic one).
2. Do your caption designs use AE **text animators** heavily, or layer-level
   keyframes? (Both work in v2; it affects which timing mechanic Spike #2 favors.)
3. AE license available on the machine that will render? (aerender needs it.)
4. Still assuming: input = already-cut clip, output = English captions, HD 9:16.
   Confirm.

## Confidence

**~92% on the v2 architecture.** The AEP-as-template + aerender pattern is proven at
industry scale (nexrender/Templater/Plainly); 100% fidelity is structural, not
hoped-for. The honest residual risk is #2 (retiming mechanics) — that's why it's a
spike before anything is built on top — and Tamil ASR word timing, same as before.
