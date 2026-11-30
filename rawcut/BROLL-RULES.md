# THE B-ROLL RULE BOOK — how Mugilan thinks about b-roll

Read this and you can place b-roll exactly like him — clip choice, timing, layout, crop,
quality. Every rule is executable and was either **measured** from his real reels or given
as a **direct correction** on a build. When the AI follows this, it makes his choices
without him. He answers only yes/no.

Sources: measured across loyola/RAW CUT-Comp 1, Muse ai/RAW CUT-Comp 2 + ROUGH CUT 2,
cursur/Comp 1 (127 b-roll layers); plus his note-by-note scorecard on 2 machine builds.
(Testing junk excluded: asvak ymf, Newest Viral Editing Style, Credit score.)

---

## 1. WHAT B-ROLL IS FOR
Cover a specific claim with a **specific thing the viewer should see** — a named event,
a real chart, a real movie scene that carries the feeling. Never generic stock. It holds
attention on a talking-head reel. It is always muted. It is short.

## 2. DURATION — the rule he corrected hardest
- **Target 2–4 seconds. Median 2.6s. Hard cap 5s.** 61% of his b-rolls are ≤3s, 88% ≤5s.
- **Never** stretch one clip across a long beat. If a spoken beat is 10s+, use a short
  2–4s clip and let the talking head breathe, or make 2 short cuts — do not place a 10s clip.
- The hook is the ONE long exception: its top-split b-roll can run the whole intro (~5s+).

## 3. LAYOUT — 92% of his b-roll is a CENTRE-CARD
Decide one per b-roll:

- **CENTRE-CARD (default, ~90%).** Landscape clip fit to **full comp width** → it naturally
  leaves black bands top & bottom → sits at vertical centre (y≈0.5) on a **black solid**.
  Captions on top. Use for charts, movie scenes, screen recordings, podcasts, most footage.
- **HOOK-SPLIT (first beat only).** Screen split into two halves:
  **b-roll fills the TOP half, HIS FACE-CAM fills the BOTTOM half.**
  - Both halves are **masked to their exact half** so they tile perfectly — NO black band,
    NO overlap. (His face is a *portrait*: if you just "scale to cover" it overflows upward
    and covers the b-roll — you MUST mask it to the bottom rectangle.)
  - B-roll starts at **second 0**.
  - B-roll and the face-split **end on the same frame**; after the hook his face returns to
    full-frame. Never leave the face stuck in the bottom half with black on top.
  - Never a black solid in a split — his face goes in the bottom, as the 2nd layer.
- **EVIDENCE-SPLIT (rare, one proof beat).** Two b-rolls: one top half, one bottom half
  (e.g. the fall on top, the crowd below). Same masking rule.
- **FULL-FRAME (rare, crowd immersion only).** Clip covers the whole 9:16 frame. Only for a
  dense crowd that should swallow the screen.

Split (top/bottom) is only ~8% of b-roll — reserve it for the hook and one evidence beat.

## 4. QUALITY GATE — reject or fix before placing
- **Reject** low-res (<480p, and prefer ≥720p), blurry, or watermark-in-the-middle clips.
  He hates shitty quality. A tiny upscaled 480p card looks bad — get a fuller/higher-res one.
- **No baked-in picture-in-picture / split montages** inside the source clip. Check frames
  across the clip, not one thumbnail — a clip that shows a second inset image is out.
- **Burned-in text**: acceptable ONLY as a **croppable top or bottom strap** — then CROP it
  off (enough to fully remove it) and re-fit the clean part. News title-bar framing = reject.
- **Images/charts**: keep their **native aspect ratio** (never distort); size to sit centred
  with a little breathing room. Crop only a burned title, nothing that squishes it.
- b-roll is **always muted**.

## 5. CHOOSING THE CLIP — his sourcing order
- Search the **specific named thing**, not a generic phrase. Named event → the real footage
  (e.g. "Bharuch walk-in interview stampede"). A feeling → a **real movie scene**. A stat →
  the **primary-source chart**.
- **Movies default to Tamil**, newest availability, findable on YouTube; classic Tamil OK.
  Pick the film scene that shows *exactly* the beat: a phone call, a job interview, working
  hard, waiting, a crowd gathering.
- The clip must sit on the **exact transcript beat** it depicts — a "get a job" scene goes on
  the "get a job" line, not the nearby "problem" line.
- **Calls / conversations**: a **serious, single-person, continuous** shot — not two people
  laughing (reads as lovers, wrong tone).
- **Working / success beats**: someone at a laptop, focused or satisfied — not a song montage.
- **Trim to only the wanted action.** If the source cuts away mid-scene, cut the unwanted
  middle out and **join the two wanted parts** so the placed b-roll is one clean beat.
- Prefer **movie / real-incident** footage over corporate-stock crowds (stock isn't reel-worthy).
- **Timing selection matters**: pick the *few seconds* where the subject is clearest, cleanest,
  and most legible at phone size — not just the clip, the exact in/out.

## 6. TYPE MIX & DENSITY
- ~**14% images** (charts, app screenshots, figures), ~**86% video**.
- ~**6–10 deliberate b-rolls per minute** on talking beats; leave breather gaps — not every
  sentence needs cover.

## 7. HOW THE MACHINE EXECUTES THIS (pipeline contract)
plan (transcript → beats+what+queries, per §5) → search (specific queries) →
proxy (360p first-4min, scrub frames) → contact sheet → **vision pick** (this rule book +
his own frame if available; flag genuine ties for him) → grab (HQ mp4, trim exact seconds,
crop burned text) → build (layouts per §3, masks for splits, black solid for centre,
captions on top, muted) → **self-evaluate** (snap frames, critique each slot against every
rule here, fix, repeat) → render to Downloads.

Housekeeping so AE stays fast: reuse already-imported footage (never re-import), call
removeUnusedFootage() + purge caches after each build, and never touch RAW CUT (duplicate it).

## 8. SELF-EVALUATION CHECKLIST (run on every slot before calling it done)
1. Duration 2–4s (hook exempt)?  2. Right layout (centre unless hook/evidence/immersion)?
3. Split masked & tiled, face in bottom, ends with b-roll?  4. ≥720p, sharp, no mid watermark?
5. No baked-in PiP?  6. Burned text fully cropped?  7. Image native aspect?
8. Clip on the exact transcript beat?  9. Call = serious single person?  10. Muted?
11. Best few seconds chosen?  12. Movie/real over stock?
Any "no" → fix and re-render that slot.

---

# GENERAL-USE AGENT (works on ANY video, zero tuning) — the 4 brains

The rules above encode taste. These 4 decision-brains replace hand-tuning so the agent hits
~90% on any transcript, not just one we tuned. The bar is not "b-roll exists" — it is
**"would this stop a scroll?"**

## The scroll-stopper bar (the ONLY bar that matters)
Every b-roll must make a viewer PAUSE. It qualifies only if it is at least one of:
- **MOVING** — real footage, a movie scene, or a screen-RECORDING of action. (Static images kill
  retention. A frozen UI menu = fail. If a chart/headline is essential, use a screen-recording,
  a push-in/Ken-Burns, or a dramatic reveal — never a dead still.)
- **RECOGNIZABLE / real** — a famous scene, a real incident, a real product-in-use, a real face.
- **EMOTIONALLY charged** — tension, triumph, shock, humour.
If a slot is none of these, it is a 20% slot — cut it or re-pick.

## Brain 1 — EDITORIAL PLANNER (storyboard)
Read the transcript, find the beats, and for EACH beat decide *the most gripping thing to show*,
biased HARD to motion/cinematic. Think like a top short-form editor, not a literal illustrator.
- Product/tech content → show the PRODUCT IN ACTION (screen-recording of the feature actually
  happening, a satisfying before/after, real people reacting) — NOT a static settings menu.
- Story/claim → the real footage, the real face, the movie scene that carries the feeling.
- Stat/news → the headline slamming in with motion, or a screen-recording — never a dead chart.
Output a STORYBOARD: per beat = {t0,t1, what_to_show, type, why_it_stops_a_scroll, layout,
duration 2-4s, queries[] (worded to find MOVING footage)}. Not every line needs b-roll — leave
breathers. ~6-10 per minute.

## Brain 2 — VISUAL-FIRST SOURCING
For each beat, the queries must hunt MOVING/cinematic footage first: "<thing> scene", "<product>
demo screen recording", "<event> footage", "<movie> <moment> scene". Only fall back to a still
image if no motion source exists — and then plan a push-in.

## Brain 3 — MOTION-BIASED PICKER
Vision-pick that REJECTS static/flat and rewards movement, faces, action, legibility at phone
size. Use the multi-frame motion score (frames differ a lot = motion = good). A clip that looks
identical across its frames is static → reject unless it's an essential reveal.

## Brain 4 — SCROLL-STOPPER CRITIC (loop)
After building, a harsh critic scores EVERY slot 0-100 on "would this stop a scroll?" plus checks
VARIETY (not all the same type) and PACE (2-4s, breathers). Any slot < 70 → re-pick with a better
brief. Loop until the whole reel passes — not just until b-roll is present.

## The general loop
transcript → Brain1 storyboard → Brain2 queries → search/proxy(+motion score) → Brain3 pick →
grab → build (AE) or composite (ffmpeg, headless) → Brain4 critic → re-pick fails → repeat.
No per-video slot authoring. The storyboard + critic ARE the generalization.

---

# GATED SELECTION v2 — verify each clip before it's ADDED (A/B-proven 2026-07-21)

The rule that fixes "bad clips" and "wrong hook" (full craft in SHORTFORM-MASTERCLASS.md, sources in
SHORTFORM-READING-LIST.md). **Core shift: a clip is ADDED only if it PASSES every gate; if none pass, the
beat gets NO b-roll.** We reject 20 to keep 1 — never force a clip into a slot.

## Beat-map by FEELING, not the noun
Before searching, tag each beat: the most evocative WORD, its emotional VALENCE, its narrative FUNCTION
(contextual/emotional/transition/symbolic), and LITERAL (show the exact named thing) vs CONCEPTUAL (show
the emotion). Write a one-line **feeling brief** and search THAT — not the raw sentence. Store it as the
beat's `feeling` field; the CLIP content-match gate scores against it.

## The gate stack (mechanical, in `broll_gated.py` — auto-run in the pipeline)
A candidate must pass ALL: **1 shot-clean** (inside one shot) · **2 motion** (optical-flow ≥ 1.5, kills
static) · **3 CLIP content-match** (local clip-ViT-B-32 cosine(keyframe, feeling) ≥ 0.22 — on-feeling) ·
**4 novelty** (not same subject/source as the last 2). Resolution ≥720 is verified after the HQ grab, not
on the 360p proxy. Then the JUDGMENT gates on top (Qwen description + editor eye): **contradiction/valence**
(auto-reject anything whose tone fights the line — worse than no b-roll), **wallpaper** (kill generic
crowds/skylines/handshakes with no story function), **glance-legibility** (one clear subject parseable in
<1s). CLIP alone is permissive — Qwen content read + these judgment gates are the ceiling.

## The HOOK is a separate gated pass (this was our biggest bug)
Classify the hook TYPE first. **Verbal hooks** (bold claim / stat / pain-point / question) → keep the
CREATOR'S FACE for the opening 1–2 shots; do NOT force b-roll. **Visual hooks** (in-medias-res / before-
after / split / shock) → b-roll may lead, but the split's top-half clip is scored against the reel's whole
HOOK-PROMISE line (not the words spoken that instant), must pass a standalone "stop-scroll muted & cropped"
test on its most-striking-frame-in-first-1.2s, show the result while withholding the mechanism, one focal
point in the 900×1400 safe box, face in the bottom half. If no clip clears the bar → face-lead, no b-roll.

## Duration & cut mechanics
Hook micro-cuts 0.4–1.5s; body 0.8–2.0s default, ≤5s, NEVER past the spoken phrase. Anchor the b-roll
in-point to the word-level ASR timestamp of the emphasized word (mlx-whisper). L-cut in (audio holds
0.2–0.5s) / J-cut out. Keep ~60/40 A/B; never 2+ b-roll cutaways without a face beat in a 10–15s window.
