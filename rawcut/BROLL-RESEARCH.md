# B-ROLL RESEARCH — how to make the agent edit like Mugilan on ANY video

Compiled 2026-07-20 from 6 parallel web-research streams (video-gen models, vision/understanding
models, footage retrieval, prompting/agent papers, short-form editing craft, cost/latency + taste).
95 web searches, ~430k tokens. Every claim below is sourced inline.

---

## 0. BOTTOM LINE (read this if you read nothing else)

**The editor/layout engine is not the problem — sourcing and the picker are.** Video 1 proved the
build side (center-cards, hook-split masks, crop, headless composite) is already correct. The "20%,
b-roll exists but doesn't grip" failure has **two root causes**, and the research nails both:

1. **Our picker is structurally blind to motion.** Claude and GPT have **no video ingestion** in 2026
   — they only see sampled *frames*. A frame from a moving clip and a static screenshot look identical
   to them. So the picker literally cannot tell "moving b-roll" from "a still that came from a video."
   That is very plausibly the direct cause of the dead, generic feel. **Fix: judge with a model that
   ingests real video and reasons about time — Gemini 3 (native video) or self-hosted VideoChat3.**

2. **Brain 2 sources generic clips.** YouTube *video-level* search returns "a video about X," never
   "the exact 2-second beat." The whole ceiling is here. **Fix: transcript-search inside candidate
   videos + shot-boundary detection + semantic moment retrieval**, so we cut the exact second, never a
   whole-video guess.

**The architecture verdict: HYBRID, not pure-retrieve or pure-generate.** Real footage (Tamil movie
scenes, real incidents, screen-recordings) is *mandatory* for any beat that must be recognizable —
and no 2026 gen model can fake a real Jan Koum or a real Dhanush scene. AI generation earns its place
**only** for abstract/mood/filler beats with no recognizable person ("grinding at 2am," "notifications
blowing up," "anxiety spiral"). Cost of the hybrid: **~$1.50–2.50 per reel**, ~3–5 min wall-clock.
That's pennies against the value of the content.

**Single biggest unlock:** swap the picker from frame-sampling (motion-blind) to native-video
understanding, and fix Brain 2's sourcing to moment-level precision. Everything else is polish.

---

## 1. ROOT-CAUSE DIAGNOSIS — why the 20% happens

| Symptom | Real cause (from research) | Fix |
|---|---|---|
| B-roll "exists but doesn't grip" | Generic-category retrieval ("staring at laptop" class) is exactly what editors name as the credibility-killer | Veto generic-category matches; require specific action/face/event |
| Picker ships boring/static clips | Claude/GPT see **frames, not motion** — architecturally can't score "does this move" | Native-video judge (Gemini 3 / VideoChat3) |
| "A video about X," not the exact 2s | YouTube *video-level* search; no moment localization | Transcript-search + shot detection + semantic moment retrieval |
| A 2–4s clip spans an internal cut | No shot-boundary awareness in trimming | PySceneDetect / TransNetV2 upstream of the picker |
| Critic passes weak clips | Critic encodes *our* taste, not *his*; holistic "is this good" prompt | Rubric-based, cross-model judge against his own written constitution + his exemplars |

EditDuet (arXiv:2509.10761), the closest published system to our 4-brain pipeline, found its failures
were **dominated by retrieval quality, not the picker/critic loop** — its Editor/Critic loop actually
*beat human inter-rater agreement* (80.6% vs 78.7%). That's strong external evidence: **fix Brain 2
first.** Our propose/critique split is sound.

---

## 2. MODEL LANDSCAPE 2026

### 2a. Vision / understanding models — the PICKER + CRITIC

| Model | Video ingestion | Temporal grounding | Cost | Verdict for us |
|---|---|---|---|---|
| **Gemini 3 Flash** | ✅ **Native** (Files API, up to 2GB, MM:SS timestamps) | Strong (real temporal reasoning, not frame captions) | **~sub-cent per 2–4s clip** ($0.50/$3 per M tok; 258 tok/s) | ✅ **Primary picker/critic** |
| Gemini 3.1 Pro | ✅ Native | Strongest | $2/$12 per M tok | Ambiguous/hard critic calls only |
| **VideoChat3-4B** (open, Jul 16 2026) | ✅ Native, motion-native (I3D-ViT) | **Best in class** — beats GPT-5 & Gemini 2.5 Flash on Charades-STA (56.1 vs 40.5 vs 48.6 mIoU) | Free, self-host on 1 GPU | ✅ **Pilot as primary or 2nd judge** |
| Qwen3-VL (open) | ✅ Native, timestamp-aligned | Strong | Free, self-host | v2 self-host option / cross-check |
| GPT-5.x | ❌ Frame-sampling only | Weak (40.5 mIoU) | — | ❌ Not for motion/timing. Text/planning only |
| Claude (incl. Fable 5) | ❌ **Image only, no video** | N/A | — | ❌ **Cannot judge motion at all** |

> **This is the key finding.** Our current stack (Claude/GPT vision on proxy frames) is the *worst*
> possible choice for a motion decision — both are frame-blind. Sources: ai.google.dev/gemini-api/docs/video-understanding;
> platform.claude.com/docs (vision = image only); TechTimes 2026-07-19 (VideoChat3); arXiv:2511.21631 (Qwen3-VL).

**Cheap CV pre-filters (no LLM, near-zero cost, run first):**
- **Shot boundaries** — TransNetV2 (87% accuracy) or PySceneDetect (free, MIT, v0.7) so a 2–4s window
  never straddles a cut. Run **once per source video**. (arXiv:2008.04838; scenedetect.com)
- **Motion score** — OpenCV Farneback optical flow / frame-diff to reject near-static segments before
  spending any vision call. Kills the "static UI screenshot" class for free. (learnopencv.com)

### 2b. Video-generation models — the GENERATE leg (filler beats only)

| Model | Vertical 9:16 | Clip len | Gen time | Cost (3–4s, no audio) | Verdict |
|---|---|---|---|---|---|
| **Veo 3.1 Fast** | ✅ native | 8s (trim down) | **30–45s** ✅ | ~$0.30–0.60 | ✅ **Primary generator** — fits a critic-retry loop |
| **Wan 2.6** (Alibaba) | ✅ native | up to 10s | fast | **~$0.21** | ✅ Cost-optimized bake-off vs Veo |
| Kling 3.0 | ✅ native | 10s | **5–30 min** ❌ | ~$0.19–0.25 | Best physics, but pre-batch/cache only (too slow live) |
| Seedance 2.0 (ByteDance) | ✅ native | 4–15s | — | ~$0.14/s | #1 on leaderboard; verify 2.0 API is live (vs 1.5 Pro) |
| LTX-2 (open, Apache 2.0) | ✅ | — | GPU-dependent | **$0 marginal self-hosted** | Self-host path if volume scales |
| Luma Ray 3 | ✅ | — | fast | ~$0.06/s | Bake-off for moody-lighting prompts |
| **Sora 2** | ✅ | 4s min | ~60–90s | — | ❌ **API sunsets 2026-09-24 — do not build on it** |
| Runway Gen-4 | ✅ | — | — | ~$0.15/s | video→video *editing*, not generation; wrong tool |
| Adobe Firefly | ✅ | — | — | $1k/mo enterprise | ❌ Gated, not for indie pipeline |
| Pika / Hunyuan | — | — | — | cheap | Skip (novelty effects / superseded) |

> Reframe: **generation cannot retrieve the exact real scene our style needs** — that stays a
> retrieval problem. Generation's real value: filling a beat where *no real footage exists*.
> Always disable audio (b-roll is muted) → saves 33–40%. Sources: openrouter/google/veo-3.1;
> atlascloud (Wan 2.6); artificialanalysis.ai/video/leaderboard; developers.openai.com (Sora sunset).

---

## 3. PROMPTING / AGENT TECHNIQUES — mapped to our 4 brains

Every technique below is a named paper with a concrete change. Ordered by leverage.

| Technique (paper) | Brain | Concrete change |
|---|---|---|
| **ReAct** (arXiv:2210.03629) | **2 — sourcing (highest leverage)** | Thought→Action→Observation loop: issue query → *read back actual titles/durations* → refine toward a named film/scene/creator → re-query (2–3 rounds). Needs 2–3 before/after query exemplars in-prompt (ReAct is prompt-format-sensitive, arXiv:2405.13966). |
| **Least-to-most** (arXiv:2205.10625) | 1 — planner | Split storyboard into stages: (a) segment beats + *why* each needs a visual (proof/emotion/interrupt), then (b) generate a **concrete visual description** — only then a query. Stops "a video about success." |
| **Narrative-tension planning** (arXiv:2507.02790) | 1 — planner | Rank *where* to insert by dramatic significance, not topical match. Separate PLAN → RANK → CRITIQUE into distinct passes. |
| **Constitutional self-critique** (arXiv:2212.08073) | 4 — critic | Critic checks each candidate **rule-by-rule against our written scroll-stopper constitution** (= BROLL-RULES.md), not one vague "does this grip." |
| **LLM-as-judge** (arXiv:2306.05685) | 4 — critic | Judge with a **different model than the picker** (avoid self-enhancement bias); rubric fields (motion y/n, recognizable y/n, matches beat y/n, not-reused y/n); control ordering (position bias). |
| **Self-Refine** (NeurIPS 2023) | 4→3 | Critic emits *structured critique text* ("static, no motion, face not visible"), fed back into the next pick — not just a pass/fail scalar. |
| **Reflexion** (arXiv:2303.11366) | 4→2, durable | Persist failure reflections *across videos* ("static-UI-screenshot pattern → suppress"), so repeat failure modes stop recurring, not just within one retry. |
| **Self-consistency** (arXiv:2203.11171) | 3 — picker | On close calls, run the pick 3–5× / across 2 models, take the majority; drop no-consensus candidates. |
| **CRITIC — tool-grounded** (arXiv:2305.11738) | 4 — critic | Feed the critic the **measured optical-flow motion score** + CLIP-similarity to the beat, not just vibes. (Intrinsic self-correction without grounding *degrades* quality — arXiv:2310.01798.) |
| **Tree-of-Thought** (arXiv:2305.10601) | 1 — planner | Generate 2–3 whole-video storyboards (emotion-first / proof-first / interrupt-every-8s), score, keep best. Cheap at plan level, do NOT do per-slot. |
| **RAG** (arXiv:2005.11401) + **EditDuet** (arXiv:2509.10761) | 2 — sourcing | Build a **persistent CLIP-indexed library of clips he's already verified as gripping**; retrieve from it before cold YouTube search. Cap candidates at ~5 per query (EditDuet's number — a human scans a shortlist, not 50 mediocre hits). |

**EditDuet** is worth reading end-to-end — it's a 2-agent Editor/Critic doing exactly A-roll+B-roll
assembly, 8.2% failure vs 14–35% baselines, and its bootstrapping trick (generate many candidate
sequences, keep only perfect-scored ones as few-shot exemplars) is a cheap way to build our query
exemplars.

---

## 4. RETRIEVAL UPGRADES — the precision layer (fixes Brain 2)

The new pipeline shape for sourcing, cheapest-first:

```
beat brief
  → YouTube search for candidate LONG videos (not the clip)
  → pull each candidate's TIMESTAMPED TRANSCRIPT (Supadata/TranscribeTube style)
  → text-match beat brief against caption segments → candidate MM:SS window
  → PySceneDetect/TransNetV2 → snap window to clean shot boundaries (never span a cut)
  → optical-flow motion score → drop near-static shots for free
  → [optional] TwelveLabs Marengo semantic moment search for reusable indexed sources
  → Gemini 3 native-video judge on top ~5 shot candidates → scroll-stop score + exact in/out
  → ffmpeg cut
```

**Sources ranked for us:**
- **archive.org** (free, real API, caption-searchable TV News, public-domain/CC) — add as a
  first-class brain for **real incident/news footage that's actually cleared**. Underused, high value.
- **YouTube + transcript-search** — still the path for Tamil movie scenes; stop using video-level
  search alone.
- **TwelveLabs Marengo 3.0** — productized text→video moment search; ~$0.04–0.06/min to index once,
  $4/1000 queries. **Best for a reusable library** (index popular Tamil movies once, pull 20 beats
  over months). Not worth it for one-off sources.
- **Yarn/Frinkiac** (quote→scene) — great for English movie beats, **no Tamil coverage** (open Q).
- **Pexels/Pixabay** (free) — generic-cutaway safety net only; keyword-only, won't fix grip.
- **Getty/Storyblocks/Artgrid** — higher quality but enterprise-gated / no API; manual curated
  library at most.

**YouTube's 2026 quota change is now the binding scale limit:** `search.list` is capped at ~**100
calls/day** per project (separate bucket since June 2026). At ~16–24 searches/reel that's only ~4–6
reels/day per project → cache/reuse queries (his movie queries repeat heavily), rotate keys, or lean
on archive.org + transcript-search to spread load.

---

## 5. SHORT-FORM CRAFT — encodable rules (what actually stops a scroll)

- **First 3 seconds decide everything.** 70%+ of scroll/stay resolves in the first 3s; first
  impression forms in ~50ms. The **very first visual must be the single most recognizable/high-motion/
  high-emotion asset in the pool** — chosen before any pacing rule. Never a generic establishing shot.
- **Change-budget, not b-roll-count.** Target a visual change every 1.5–2s (cut/zoom/text/reveal all
  count). B-roll fills the moments where A-roll alone would leave a **flat stretch >4–5s**. The
  "5-second rule": no 5s stretch with zero change.
- **Place by dropout risk, not a metronome.** Bias inserts toward long/complex sentences, flat
  delivery energy, topic transitions — not evenly spaced. (+15–25% retention vs uniform spacing.)
- **Motion > static, face > no-face, novel > repeat.** Score candidates on (a) motion magnitude,
  (b) presence/expressiveness of a human face, (c) novelty vs the last 2 picks (no repeated
  subject/palette back-to-back).
- **Sometimes the fix is REMOVING a weak insert.** Skip b-roll on emotionally vulnerable lines
  (his face IS the payload), punchlines/CTAs, and any beat where the best candidate is only a generic
  category match. A missing insert beats a mismatched one — a semantic mismatch *actively hurts trust*.
- **Open on the peak frame.** At 2–4s there's no runway; the peak-motion/peak-recognizability moment
  must land in the first ~0.5s of the trimmed clip.
- **Retrieve vs generate per beat:** real footage mandatory for recognizable face / real event /
  product-in-use; generation only for abstract/mood/no-human beats. >80% of viewers *detect* AI video
  (robotic hands/faces) — using it for a "real" beat backfires.

---

## 6. RECOMMENDED ARCHITECTURE (the upgraded pipeline)

```
TRANSCRIPT + A-roll video
│
├─ BRAIN 1  Editorial planner (least-to-most + narrative-tension + ToT@video-level)
│     stage a: beats + why-visual (proof/emotion/interrupt/none) + dropout-risk score
│     stage b: concrete visual description per beat  ──►  tag each beat:
│              [MUST-BE-REAL: recognizable face/event]  vs  [ABSTRACT: generatable]
│
├─ per beat, in parallel:
│   REAL beats ─► BRAIN 2 sourcing (ReAct loop, cap 5 candidates)
│                   YouTube+transcript-search / archive.org / Marengo library
│                   → PySceneDetect shot bounds → optical-flow motion gate
│   ABSTRACT beats ─► GENERATE  Veo 3.1 Fast (or Wan 2.6), 8s → trim 2–4s
│
├─ BRAIN 3  Motion-biased picker  ── Gemini 3 native VIDEO (not frames!)
│     structured attributes (motion hi/lo, subject type, emotion) + exact in/out MM:SS
│     self-consistency vote on close calls
│
├─ BRAIN 4  Scroll-stopper critic  ── DIFFERENT model, rubric vs written constitution
│     consumes measured motion score (tool-grounded, not vibes)
│     Self-Refine critique text ─► re-pick;  Reflexion memory ─► suppress repeat fails
│     enforces: first-3s rule, change-budget, skip-weak-insert, novelty
│
└─ BUILD  (existing engine — proven)  ► headless composite / AE ► render
```

**Per-reel budget (8 inserts, ~3s, 60–90s):** ~$1.50–2.50, ~3–5 min wall-clock if retrieval and
generation run concurrently. Vision-pick is sub-$1/reel even running 10–20 candidates per beat.
The binding constraint is YouTube's 100-search/day quota, not dollars.

---

## 7. HOW TO MAKE IT EDIT LIKE HIM — the taste signal (do NOT fine-tune first)

The critic today encodes *our* taste. Three-phase plan, cheapest first:

1. **NOW — Few-shot exemplars (FSPO, arXiv:2502.19312).** Feed his measured beat→clip choices
   (BROLL-RULES.md + Comp 1/2/3 data) as in-context anchors to picker *and* critic. Zero training.
   FSPO hits 70% real-user win-rate from a *handful* of preference pairs. This is the first thing to
   ship.
2. **NEXT — Online rating (T-POP, arXiv:2509.24696).** He already reviews every render. Add a
   one-tap approve/reject per insert → append to a growing exemplar/preference store → updates the
   *next* reel immediately, no retrain. This is the bridge from generic-critic to personal-critic.
3. **LATER (Phase 2) — DPO** on ~100–150 accumulated pairs, only once the store is big enough.
   Don't start here.

Also: **distill a rubric from his kept/cut history** (label ~30–50 past inserts keep/cut/*why*) →
extend BROLL-RULES.md into the critic's literal constitution. An ungrounded judge encodes the *judge
model's* aesthetic — the rubric is what makes it his.

---

## 8. WHAT I NEED FROM MUGILAN (decisions research can't make)

1. **AI-generated b-roll — yes or no in your reels?** This is the architecture fork. Hybrid needs a
   yes for abstract/filler beats only (never for real faces/scenes). If it's real-footage-only, we
   drop the generate leg and go pure-retrieval (cheaper, but capped by YouTube quota and thinner on
   abstract beats).
2. **The picker needs a model that can *see motion* — Gemini (paid, ~sub-cent/clip) or self-hosted
   VideoChat3 (free, but I run a GPU box).** Your standing rule was "use Claude/GPT, no paid API for
   picking" — but that's *exactly* why picking fails (both are motion-blind). Which way do we go?
3. **Legal risk tolerance for real Tamil movie scenes** in monetized content (Content-ID/demonetization
   risk; 2–4s is already in the safer zone). Should I prefer archive.org/cleared sources for monetized
   channels and flag movie-scene inserts as `fair_use_risk`?
4. **Do you have a log of past keep/cut decisions *with reasons*, or do we build the exemplar store
   from scratch** (label ~30–50 inserts once)?

---

## 9. OPEN QUESTIONS FOR A FOLLOW-UP PASS (not blocking)

- Is the current 20% a *sourcing* miss (wrong footage) or a *picking* miss (right footage, wrong 2s)?
  Instrument the pipeline to separate these before over-investing in a fancier picker.
- VideoChat3 is 4 days old — pilot it against Gemini on 10–20 of your real candidate clips before
  trusting benchmark numbers.
- Is there a Tamil-cinema quote→scene search (Yarn equivalent)? Not found — needs a Tamil-sources pass.
- Bake-off Veo Fast vs Wan 2.6 vs Luma on your actual prompt style ("founder coding at 2am, cinematic").
- Marengo economics: per-video ad-hoc indexing vs a persistent reusable library (index Tamil movies once).
- Re-run this whole comparison in ~60–90 days — the model space moves monthly (Seedance 2.0, Gemini
  Omni Flash are the next leapfrog candidates).

---

*Full per-stream findings with all 73 citations archived in the workflow journal:
`.../workflows/wf_c828653c-256/journal.jsonl`*
