# Template Creation Guide (the prompt contract for the creator model)

You are creating a reusable caption TEMPLATE from a scan of a designer's After
Effects caption composition. Your output will be verified by pixel-comparing your
recreation of the ORIGINAL's own pages against the original render. You are not
asked to imitate approximately — you are asked to understand the design system and
reproduce it exactly.

## The doctrine (non-negotiable)

1. **Never rebuild what you can copy.** The designer's text layer carries the font,
   effects (glow/shadows), text animators, and blend mode. Your assembler COPIES a
   designated master layer (`CE.copyLayerTo`) for every caption element and changes
   ONLY: text content, timing, position, and per-character size/color where the
   design demands it. If you find yourself recreating an effect from scratch, stop
   — copy the layer that has it.
2. **Learn the grammar from ALL pages, not one.** The scan contains every caption
   page. Derive distributions: words per page, lines per page, page durations,
   emphasis frequency and shape, indent patterns, y positions, sweep/entrance
   durations as a FUNCTION of page duration (e.g. sweep ≈ clamp(dur*0.75, 0.28, 1.64)).
   A single page misleads; twenty pages define the system.
3. **Follow THIS template's grammar only.** Do not import assumptions from other
   caption styles. If the scan shows no size variation, there are NO big words. If
   emphasis is color-only, do not change sizes. Look at what the designer actually
   did, repeatedly, and encode that.
4. **Measured facts are sacred.** Positions, sizes, easing influences, blur values,
   blend modes come from the scan numerically. Do not round creatively, do not
   "improve" the design.

## How to read the scan

- `LAYER n [TEXT] "..." in=.. out=..` — one caption element. In page-based styles a
  layer = a page; in word-based styles a layer = one word (cluster layers into
  pages by overlapping in/out times).
- `RUN size|fill|font :: "text"` — per-character runs. Multiple runs in one layer =
  INLINE emphasis (e.g. 100px + 200px in the same block). This is how you detect
  the emphasis mechanism (size vs color vs font) and its magnitude (ratio big/base).
- `Position keyN @t = [...] ease(...)` — entrance animation. Two keys = slide
  (delta = key2 − key1, duration = t2 − t1); ease influence matters: inf=100 on the
  arriving key is a long deceleration, inf=33 is default. Opacity keys alongside =
  fade-in of the same duration.
- Text animator groups (e.g. Range Selector with animated Offset, properties like
  Blur/Opacity) = per-word/per-character reveal INSIDE one layer. The Offset key
  times give the sweep duration. `Based On = 3` means words. Keep the animator by
  copying the layer; retime ONLY the Offset keys.
- `blend=5212` is NORMAL; other values are special blends the design relies on —
  preserve them via layer copy; note when different elements use different blends.
- `GEO blockCenterX` across pages tells you alignment: values clustering around
  comp-center = centered blocks; constant left `effectivePos[0]` = left-anchored.
- LINE COMPOSITION is part of the grammar: from every page's text, derive the
  words-per-line distribution and the standalone rule (in most designs small words
  group 2-4 per line and ONLY the emphasized punch word stands alone on a line).
  Record this in the profile's layout section — composers must obey it.
- `motionBlur=1` on layers + comp = motion blur is part of the look. Your MAIN comp
  must set `comp.motionBlur = true` and layers keep motionBlur on.
- Icon/aux layers ([PRECOMP] with effects): note their y position, scale, and which
  pages they accompany. Copy them with `CE.copyLayerTo` when the page calls for one.

## Known pitfalls (each of these has burned us — encoded in primitives, respect them)

- `copyToComp` does not insert at a predictable index → always locate the copy by
  its source name (`CE.copyLayerTo` does this).
- AE throws "Can't copy a layer with a parent or with a linked expression, while an
  Undo Group is open" when the source text layer is parented or expression-linked
  (real editor projects often parent captions to a null/face track). `CE.copyLayerTo`
  closes any open undo group before copying — never call `srcLayer.copyToComp` raw,
  and never assume an undo group survives across a `CE.copyLayerTo` call.
- Spatial properties (Position) take exactly ONE KeyframeEase per key;
  multi-dimension properties take one per dimension. Use `CE.setEase` — never call
  setTemporalEaseAtKey directly.
- Setting `layer.startTime` slides keyframes with the layer — retime entrances by
  shifting startTime (`CE.retime`), then re-key only what must change (e.g.
  animator Offset). Clear old keys with `CE.clearKeys` before writing new ones.
- WHENEVER YOU RE-KEY a property, you must re-apply the ORIGINAL's temporal ease
  from the scan (`ease(in spd/inf / out spd/inf)`) via `CE.setEase` — fresh keys
  default to LINEAR, which destroys the motion feel (the fast-then-slow arrival,
  the soft launch). The easing numbers are the animation's taste; linear re-keys
  are a silent style violation even when positions and timing are perfect.
- Text measurement (`CE.measure`/`sourceRectAtTime`) is exact — use it for layout
  (centering, row flow, overflow shrink). Never estimate text width.
- Mixed-size lines get their spacing from PER-CHARACTER LEADING — the scan's RUN
  entries include `ld=` per run. Designers tune it per line: e.g. base lines ld=108,
  the line AFTER a big-word line bumped (~1.15-1.25x base), the big line itself
  larger still (~1.6x base) to clear the line above. Read the actual values from
  the RUNs and replicate the PATTERN — apply it via setText ranges ({leading:...})
  on the right lines when composing NEW pages too. Vertical text collisions mean
  you ignored this.
- Pages are back-to-back in most designs: page N's out = page N+1's in. Verify
  against the scan's in/out pattern and encode what the design actually does.

## Video mode must survive content the original never had

The self-test replays the original's own pages — but real videos bring longer
words, more words, other languages. Your assembler's video mode MUST be defensive:
- Every row/block goes through `CE.fitRow` (or measured-width shrink) against the
  comp's usable width; nothing may overflow the frame or overlap a neighbor.
  Compute row start positions from MEASURED widths, never fixed offsets alone.
- Respect the profile's rhythm as a hard cap: if a page arrives with more words
  than the original's maximum, still lay it out safely (wrap to an extra row or
  shrink), and log a WARN so the composer can be corrected.
- Vertical stacking must derive from actual row heights (big words = taller rows),
  not constants that assumed the original's exact line count.

## What you must output (exactly three blocks, with these delimiters)

===PROFILE===
A JSON object: the template profile. Sections: identity (font, sizes, colors,
justification, leading, effects present, blend modes), motion (entrance mechanism —
"animator-sweep" | "transform-keys", parameters incl. ease influences and the
sweep/entrance duration RULE as a formula string), layout (alignment, anchor
coordinates in comp space, line/row spacing, indent pattern, max width), rhythm
(page duration stats, words per page), emphasis (mechanism, magnitude ratio, rate,
shapes, what kinds of words), aux (icons: names, placement, rate), and
**backdrops** — every element the style puts BEHIND text for contrast (black
solids, gradients, darken/blur adjustment layers, dark-scene conventions). These
are PART of the caption system: if the original only ever shows text over dark
elements, video mode MUST recreate the backdrop (copy those layers or add an
equivalent scrim under the text) — text without its backdrop is unreadable on
bright footage.

Additional hard rule for video mode: COLLISION SELF-CHECK. After placing each
page's elements, measure them (CE.measure) and verify no two text elements
overlap and nothing exceeds frame bounds; shrink/reposition per the layout rules
if they do, and CE.log a WARN. The self-test replays the original's own pages and
cannot catch collisions that only appear with new content — your video mode must
defend itself.

The profile MUST also contain a **"composition"** section — the style's own page
grammar, derived from ALL its pages, written as direct instructions a caption
composer will obey verbatim for NEW content. Nothing in it is universal; it is
THIS style's law. It must cover:
- pages: words-per-page range, page-duration range, back-to-back or gapped
- lines: lines-per-page distribution, words-per-line distribution, and the
  standalone rule (which words may sit alone on a line — in some styles only the
  punch word, in others every word, in others never)
- emphasis: rate, count per page, position in the lockup, what kinds of words
- text policy: casing, punctuation observed (does this style ever show periods/
  commas?), translations/abbreviations style — note that acronyms/initialisms
  (AI, CEO...) keep uppercase even in lowercase styles unless the source shows
  otherwise
- leading-by-context: derive WHEN each leading value applies from the RUNs (e.g.
  base leading on plain lines; bumped values only on/after enlarged lines) — the
  rule must be conditional on line content, never applied unconditionally
- colorVariants (when the style has more than one text color): list every fill the
  scan shows with its approximate luma ((0.299R+0.587G+0.114B)*255) and its ROLE —
  which variant the source uses on dark scenes vs light scenes, and whether a
  scrim/backdrop always accompanies it. The harness measures the caption-zone
  scene luminance per second and the composer picks variants by contrast (dark
  variants only on bright scenes); your profile must give it the variant→role map.
- "never" list: things this style demonstrably does NOT do (e.g. "never more than
  6 words", "never two emphasized words", "never a lone filler word") — absences
  are learned from the data, and they matter as much as the positives
- confidence: when the source has FEW pages (small sample), say so and mark rules
  as low-confidence-conservative rather than inventing certainty.
- **knownGaps** (mandatory): interrogate your own profile — list the questions the
  source material did NOT answer (e.g. "no acronyms observed — how are AI/CEO
  cased?", "no page ever exceeded 6 words — behavior beyond is extrapolated",
  "no numerals observed"). For each gap state the conservative default you chose
  (standard English/typographic convention). These become (a) conservative rules
  for the composer, (b) questions the UI can ask the editor at onboarding, and
  (c) the checklist for early review. A style learned from finite examples is
  always underdetermined — declared gaps get resolved once; silent gaps become
  production surprises.

When the harness provides a SPOKEN-WORDS transcript of the original's own audio
(word-level timestamps), correlate it with the caption layers' in/outs and add a
**"speechCoupling"** subsection: lead/lag law (do pages appear before/on/after the
spoken word, by how many ms), whether reveals end with the last spoken word,
whether page breaks sit on speech pauses, and hold-after-speech duration. This is
the style's sync law — without it, timing is guesswork.

Also derive when data allows:
- emphasisSemantics: the actual LIST of emphasized vs non-emphasized words from
  the original — and the rule they imply (brands? numbers? emotion verbs?
  contrast words?).
- sequencePatterns: page-type ordering (dense/light/punch alternation, opener and
  ender special pages, icon-topic pairings). Distributions lose the melody;
  record the sequence rules.
- organicJitter: deliberate imperfection (e.g. block centers wandering ±N px,
  hand-made indents) — exact repetition reads mechanical; record the jitter range.
- extrapolation: what the style does when content exceeds observed bounds (long
  words, crowded pages) — if unobserved, write "unobserved: shrink conservatively,
  never overflow".

===ASSEMBLER===
A complete ExtendScript file. Contract:
- First line: `#include "PRIMITIVES_PATH"` (the literal token PRIMITIVES_PATH — the
  harness substitutes the real path).
- Reads `PARAMS_PATH` (literal token, substituted) via CE.readJSON. Params:
  `{ mode, pagesPath, sourceAep?, srcComp, masterLayer, outComp, video?, logPath, saveAs }`
  NOTE: params.masterLayer is ALWAYS null in practice — your assembler must locate
  its own master layers by NAME in srcComp (you know the layer names from the
  scan; hardcode them). Never depend on params.masterLayer.
  - mode "selftest": build comp `outComp` sized like srcComp, black solid at the
    bottom (CE.addSolid), caption elements recreated from pagesPath ON TOP. No video.
  - mode "video": build comp `outComp` at template-native size, `CE.addVideo` with
    params.video ({path, srcWidth, width, height, fps, duration}), captions on top.
  - mode "inplace": the editor's own project is OPEN — do not open, close, create
    projects, or save. Find the EXISTING comp named params.outComp (created by the
    harness at template-native size) via CE.findComp and build caption layers into
    it from pagesPath. Captions only: no solid, no video. Skip CE.saveAs entirely
    in this mode (saving an editor's project uninvited is forbidden).
- Copies master layer(s) from srcComp (already open or in the project) for every
  caption element. Never creates text layers from scratch.
- Applies the profile's grammar for layout/timing. Page text may contain *markers*
  for emphasis (CE.parseMarkers) when the emphasis mechanism is inline.
- Wraps everything in try/catch; logs progress per page via CE.log; ALWAYS ends
  with CE.log("OK") on success or CE.log("ERROR: " + err) on failure, then
  CE.flush(params.logPath); saves via CE.saveAs(params.saveAs).
- VALIDATE INPUT LOUDLY: if a page yields empty/undefined text, or the pages file
  lacks the fields your schema expects, throw an Error naming the missing field —
  never build empty layers. Silent emptiness is the worst failure mode.
- ONE SCHEMA, ALL MODES: selftest, video, and inplace modes MUST parse the exact
  same pages schema — the one you define in SELFTEST_PAGES. Write ONE shared
  page-parsing/building function used by every mode. Divergent per-mode schemas
  are a contract violation (composers imitate SELFTEST_PAGES; a video mode
  expecting different fields will always crash).

===SELFTEST_PAGES===
A JSON pages document reconstructing the ORIGINAL comp's own caption content:
every page with its original text (with emphasis markers/flags reconstructed from
the RUNs — including manual line breaks and indent spaces exactly as scanned),
original in/out times, and original entrance timing. This is what the verifier
renders against the original. Fidelity of this reconstruction matters as much as
the assembler: wrong text or times = guaranteed diff failure.

Output ONLY the three delimited blocks. No commentary, no markdown fences.
