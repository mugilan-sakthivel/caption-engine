# Market Research — Can the Raw-Cut + Caption Engine Hit $100k MRR?

*Researched 2026-07-15 via a 12-agent web-research workflow (competitors, demand, revenue
base rates, GTM). Every claim below carries a source in the agent findings; figures marked
"est." are estimates, everything else was verified against live pages on 2026-07-15.*

---

## The verdict up front

**The opportunity is real. The 3-month $100k MRR target is not.**

- **Demand: strongly validated and inflecting right now.** "AI does the editing inside the
  pro NLE" is the hottest editing topic on YouTube in Q2–Q3 2026 (verified via yt-dlp:
  tiny channels getting 16–40x their subscriber count in views). The pain is quantified:
  editors spend 2–4 minutes editing per minute of talking-head footage, and humans charge
  $30–300 per short that this engine cuts for ~$0.05.
- **Whitespace: two of the four differentiators are genuinely unoccupied.** Nobody ships
  (1) caption style *learned* from the editor's own finished project with verification, or
  (2) rough-cut with retake/story judgment tuned to a *measured personal cutting profile*.
  ("Editable output" and "in-NLE panel" alone are NOT moats — AutoCaption, FireCut,
  AutoPod already do those.)
- **$100k MRR in 3 months: <1% probability.** Only 3.3% of SaaS companies reach $1M ARR
  (~$83k MRR) within a *year* (ChartMogul, n=6,525). The only two 90-day cases in this
  category — Submagic ($83k MRR in 90 days) and Opus Clip ($1M ARR in 14 days) — were
  zero-install web tools with viral output loops, 10k affiliates, and $20–50k/mo ad spend.
  A pro-editor NLE panel inverts every one of those accelerants.
- **Realistic bands:** 3 months → $1k–5k MRR organic, $5k–30k MRR with aggressive
  affiliate/influencer spend. 12–18 months → $30k–100k MRR is a defensible ambition IF
  the product expands beyond AE-only and lands agencies.

---

## 1. Competitive map (all pricing verified live, Jul 2026)

### Cloud creator tools (replace the editor — different buyer)
| Product | Price | Revenue | Rough cut? | Style learning? | Editable output? |
|---|---|---|---|---|---|
| **Descript** | $16–50/mo | $50–65M ARR est., OpenAI-backed | **YES — Underlord** does retakes, dead air, story condensation | No (brand kits only) | Lossy XML, no AE |
| **Opus Clip** | $15–29/mo | ~$20M ARR, $215M valuation (SoftBank) | No (clips finished video) | No | XML with *baked* captions |
| **Submagic** | $19–69/mo | $8M ARR bootstrapped, 13 people | Silence/tics only | No (hand-tuned templates) | Flat MP4 + SRT |
| **Captions.ai** | $10–280/mo | $500M valuation, $100M raised | Partial, audio-desync bugs | No | Closed ecosystem |

### The rough-cut niche (closest feature comps)
| Product | Price | Traction | The gap vs us |
|---|---|---|---|
| **Gling** | $10–40/mo | 50k+ creators, $2M raised — **threat: HIGH** | Bad-take removal at ~77.5% precision, one-way XML, no story order, no style learning, no AE |
| **Eddie AI** | $167–1,250/mo | ~$550k ARR est. | Real story intelligence but cloud, upmarket, Premiere/Resolve/FCP only |
| **AutoPod** | $29/mo | Premiere podcast standard | Silence + multicam only — "our RAW CUT is AutoPod + a brain" |
| **FireCut / AutoCut** | $10–20/mo | Growing fast — **threat: HIGH (FireCut)** | In-NLE panels (closest architecture), repetition≠retake intelligence, most likely to port to AE |
| **TimeBolt / Recut** | $17/mo / $129 once | 11.7k paid users lifetime / ~600 users | Dumb silence cutting; sizes the low end |

**Key structural fact:** every in-NLE / desktop pro-editor tool tops out at lifestyle scale
(TimeBolt ~$170k/yr; top aescripts author: $120k gross *lifetime*). The $10M+ winners are
all zero-install cloud tools with viral loops. This is the single most important number in
this document.

### Incumbent threat (the clock)
- **Adobe AI Assistant went PUBLIC BETA in Premiere June 18, 2026** and PRIVATE BETA in
  After Effects. It already assembles "a working starting point." Reviews call it
  inconsistent, cloud-bound, credit-metered, generalist. **Window: ~12–24 months** before
  Adobe does a credible generic one-button rough cut natively.
- **DaVinci Resolve 20 IntelliScript** already does retake-aware timeline assembly FREE —
  but script-first (you supply the script).
- Nothing shipped or announced anywhere does **style learning from a finished project with
  pixel verification**. The style layer is the durable wedge; generic assembly is not.
- **Platform risk is real:** the panel is CEP. Adobe has confirmed CEP will die
  ("not a matter of if"); Premiere 25.6 already superseded it — and **AE has no UXP target
  yet**, so everyone in AE is on the same deprecated rails. Plan for a rewrite on Adobe's
  schedule.

---

## 2. Demand evidence (verified 2026-07-15)

- **The Joseph video:** 53,157 views in 4 days (~13,290/day) on a 175k channel — confirmed
  and still climbing.
- **The breakout signature:** Soroosh Hedayati (3.4k subs) → 137,205 views on "I taught
  Claude to use Premiere Pro"; Momentohm (1.8k subs) → 56,863 views; CenteIA (1.7k subs)
  → 28,214 views. Small channels outperforming subs 16–40x is the algorithm detecting
  unmet demand. Publish-date clustering: ~2 relevant videos in 2024, ~5 in 2025, **15+ in
  Jan–Jul 2026**.
- **Meanwhile incumbent-tool content is flat:** Gling reviews get 423–1,957 views; a
  Descript tutorial 1,727; Opus's own tutorial 12,924. Attention has moved from standalone
  web editors to agentic AI *inside* the pro NLE.
- **What commenters say is missing maps 1:1 onto this product:** (1) setup complexity
  (CLI/API keys is the #1 question) → one-click panel; (2) token-cost anxiety ("bleed
  tokens") → "$0.72 for 10 videos" is literally a video title already; (3) demos oversell
  one-click → a true one-button engine; (4) fear AI cuts emotional beats → non-destructive
  draggable layers with markers; (5) privacy/local-files demands (24-like comment) → runs
  on the editor's own machine.
- **Reddit pain, quantified:** 2–4 min editing per minute of footage; ~4 hrs per short;
  a 48–72 shorts/week operation = ~120 hrs/week of human editing. A 2025 creator asked
  *verbatim* for "an AI editor that compiles your takes and asks which one you prefer."
- **Skepticism is the headwind:** pro editors default to "every AI plugin is a gimmick,"
  and some attach stigma to AI-edited output. The non-destructive/editable framing is the
  trust answer.
- **Warning:** the demand wave is already spawning Premiere rough-cut competitors
  (BuzzRolls Studio, Momentohm's plugin, Cutback, free Claude "skills"). None target AE or
  style learning — yet.

## 3. Who the buyer is

**The EDITOR (and small editing agencies), not the creator.**

- Editable .aep + learned personal style are worthless to a creator who wants a finished
  MP4 — that lane is a price war owned by Opus Clip (10M users, SoftBank).
- For an editor billing $30–300/video, saving 1.5–3 hrs/video at $0.05 marginal cost is
  $600–1,500/mo of recovered billable capacity → $49–99/mo is trivially ROI-positive.
- Pool: ~43.5k US employed editors (BLS) + a freelance layer proxied at 500k–1M
  (r/VideoEditing 516k, editing Discords 17k–133k); the hard gate is AE itself
  (~2M users, low-confidence est.). $100k MRR ≈ 2,000 seats at $49 ≈ 1–2% of the two
  biggest editing Discords. **Pool size is not the constraint; distribution and month-2
  retention are.**
- Agencies are the real revenue path: $2.5k–6k/mo retainers, 20–40 videos/mo. A $199–399/mo
  multi-seat plan with shared style profiles displaces labor worth 10–50x its price.
  Plausible $100k mix: ~300 agencies × $199 + ~800 solo × $49.

## 4. Why 3 months to $100k doesn't happen (the honest math)

- Base rate: 3.3% of SaaS reach ~$83k MRR within a **year**; 3 months is strictly rarer.
- Submagic's 90 days took: 30%-lifetime affiliate program at day 30, 50–70 seeded TikTok
  creators posting daily, $20–50k/mo Meta ads, ~2,500 new paying customers/month — and it
  still ran **15% monthly churn**. Every famous "fast $100k" indie case (HeadshotPro,
  Photo AI) was one-time revenue off a huge Twitter audience; Photo AI took 18 *months* to
  $100k MRR.
- $100k at $49/mo = ~2,041 paying seats. The biggest in-NLE tool on record (TimeBolt)
  acquired ~1,000 customers in its *lifetime*. Hitting the target in 90 days means
  outgrowing every documented NLE-plugin's lifetime base in one quarter.
- Churn is hostile at this price point: sub-$50/mo AI tools retained only ~23% of gross
  revenue in 2025 ("AI tourists"). The anti-churn story IS the product: "it learned *your*
  style" compounds with use and is the lock-in.

## 5. What to actually do (ranked by verified speed-to-revenue)

**Positioning:** *"It learns YOUR style and hands back YOUR project."* Not "AI edits your
video" (crowded, distrusted) — sell the style layer; the assembly engine is the demo hook.

1. **Ship the wedge where demand is provably viral, fast.** The YouTube wave is
   Premiere-centric and the #1 commenter friction is setup. A one-click panel demo —
   "40 minutes of raw footage → story-ordered rough cut, every cut draggable, $0.05" —
   is the exact content format currently going 16–40x.
2. **Do the Submagic affiliate playbook from day 30:** 30% lifetime-recurring commission,
   seed 30–50 editing-niche micro-creators with free access + demo footage. This is the
   only verified 90-day revenue engine in the category ($1.6M ARR from 10k affiliates).
3. **Free spec-cuts in public** (your Tamil-content instinct, validated with a caveat):
   raw→raw-cut before/afters for 10–30 mid-size creators, posted publicly. Verified as a
   client-acquisition move (an editor landed Ali Abdaal via a trial edit); the "$2–3k/mo
   posting about tools" figure could NOT be verified (best documented: ₹95k/mo from
   services). Treat as content marketing + design-partner recruitment, not a revenue line.
4. **Education channel to the exact ICP:** Ultimate Editors is 493 members × $97/mo
   (~$48k/mo est.) on Skool, built off free tutorials. Free "how I raw-cut with AI"
   tutorials → the tool is the featured workflow.
5. **Pricing:** Solo $29–49/mo (flat generous quota — credits are the most-hated mechanic
   in this category), Pro $69–99, Agency $199–399 multi-seat with shared style library.
   Optional perpetual license $249 (aescripts culture) as early cash only. BYOK as an
   enterprise trust option, never the pricing architecture. Margins are 90–99% at every
   tier ($0.05 COGS).
6. **Product Hunt + named-creator endorsements** in month 2 (Gling's path): a spike +
   credibility, not a business.
7. **Skip AppSumo** (70% cut, brand anchor damage, 40% of LTDs dead in 3 years) and skip
   cold agency outreach at scale (0.26% interest rate) — design partners only.

### The three strategic decisions the research forces

1. **AE-only caps the ceiling.** Raw-cut demand lives in Premiere/Resolve; repeated
   "need this for DaVinci/Final Cut" comments. The style-learning engine is AE's unique
   asset (AE *is* where caption craft lives), but the raw-cut engine should plan a
   Premiere surface (or XML/EDL export) early. FireCut/AutoCut will not wait.
2. **The 12–24 month Adobe clock** means the moat must be the style layer + the measured
   personal profile + the verify loop — things a generalist cloud agent structurally
   doesn't do — not generic assembly.
3. **CEP is deprecated with no AE migration target.** Keep the panel thin (it already is —
   the engines are Python/Node outside the panel), so the eventual UXP/whatever rewrite is
   a shell swap, not a product rewrite.

## 6. Realistic revenue curve (estimates)

| Timeline | Organic | With Submagic-style spend ($60–150k budget) |
|---|---|---|
| 3 months | $1k–5k MRR | $5k–30k MRR |
| 12 months | $10k–30k MRR | $30k–80k MRR |
| 18–24 months | — | $100k MRR plausible IF: Premiere surface shipped + agency tier landing + style-learning reliability proven |

The honest comp: this can beat TimeBolt/AutoPod (the ceiling of dumb tools) because it has
judgment they don't, and it can avoid Submagic's 15% churn because learned style compounds.
But it gets there on the 18-month curve, not the 90-day one — unless the product itself
changes shape (web-based, viral output loop), which would make it a different product
fighting SoftBank money.

---
---

# PART 2 — The FULL Pipeline (clip → captions → edit plan → AI animations → assembly)

*Supplemental research 2026-07-15: 5 Opus-4.8 deep-research agents + an Opus synthesis
judge, on the layers Part 1 didn't cover — the "Joseph workflow" productized end to end.
Judge confidence: 77%.*

## Verdict: BUILD IT — sequenced, never big-bang, generation always metered

The full pipeline is the **bigger prize** than the editor tool alone (ARPU $99–299 vs
$29–49; only ~335–555 customers to $100k MRR at ~$180 blended ARPU — <0.3% of the
serviceable base), and it is **higher execution risk** (COGS blowout, content-policy
walls, incumbent race). The resolution: the already-built cut+caption layers become the
safe revenue base NOW, and the animation layer ships behind it as a metered premium tier.

## 2.1 The animation layer: nobody holds more than 2 of the 4 pieces

The four load-bearing pieces are: brand-learned generation / retention-aware placement /
editable-AE-Premiere output / local cents-per-video. Verified against 15+ shipping tools:

| Camp | Closest products | What they hold | What they miss |
|---|---|---|---|
| Brand-learning generators | **Agent Opus**, Hedra ($15–75/mo), LTX Studio | learn brand from references, multi-scene | generate a NEW standalone video — no overlay on YOUR talking-head, baked renders |
| Editable generated graphics | **ChatCut** ($25/mo) — top threat | real editable clips, ProRes 4444 alpha, style-ref consistency | manual timing, per-graphic style not learned brand, browser not AE |
| Retention-aware placement | EditBuddy ($19/mo, Premiere CEP), Eddie AI | "never B-roll over the hook", NLE-editable | STOCK footage only, zero generation, zero brand |
| Generative b-roll into timeline | Descript Underlord, Chat Video Pro, Captions AI Edit | prompt→5s clip→timeline | generic prompts, preset styles, no placement intelligence |
| Transcript-to-stock | Opus AI B-roll, Submagic, Jupitrr, Revid | volume | "inserts static images instead of video" (Trustpilot), 40% discard rate |

**Three precise whitespaces, all unclaimed:** (a) no product has a still-mockup
design-approval gate before animating — everyone goes brief→video in one shot;
(b) no product combines learned-brand generation WITH retention-aware line-by-line
placement; (c) no product delivers brand-generated animated scenes as an editable AE
project on the user's own machine. The concept targets 4/4; the best competitor holds 2/4.

## 2.2 Unit economics: the layer where flat pricing dies

Verified per-5s-clip prices (mid-2026): budget ~$0.25 (Pika 2.2, Runway Gen-4 Turbo,
Seedance Fast), mid ~$0.35–0.77 (Kling 2.6 Pro, Veo 3.1 Fast, Sora 2), premium
~$0.75–1.05 (Veo Standard, Luma Ray 3). Image mockups are near-free ($0.02–0.13/img).

- **One finished short** = 7 scenes × 5s × ~2.5 retry attempts ≈ 17.5 clips →
  **$5–6 budget / $9–13 mid / $15–17 premium** per video.
- **At 15–30 shorts/month → $135–390/mo COGS per user at mid tier.** Submagic/Opus charge
  $19–69 flat only because they never call a video-gen model. One active user destroys a
  flat plan.
- **Prices fall 5–10x per ~18 months** (Veo: $0.75/s → $0.15/s in a year) — a tailwind,
  not a rescue: even halved, 30 shorts = $120–180/mo. **Metered forever.**
- **Don't route through Higgsfield**: wrapper markup (~$0.46–0.57 per 5s Veo vs
  $0.25–0.35 direct) + 90-day credit expiry. Go direct (fal/Replicate/Kling/Veo APIs).
- **Hard constraints:** Veo/Kling block identifiable-person likeness — the animation layer
  must generate abstract/explainer/product-UI b-roll, **never animate the host's face**
  (design constraint, not a blocker). Latency = minutes (paid API mandatory; consumer
  queues 5–47 min are unusable).

## 2.3 The DIY threat is net a strong TAILWIND

- **Packaging beats free recipes for non-technical buyers, decisively:** Lovable hit
  $500M ARR (May 2026) with growth *accelerating* despite free Cursor/Claude Code — 80%
  of its builders are non-technical. Bolt: $0→$40M in 5 months. Zapier: $310M ARR against
  free automation. n8n Cloud charges €20–50 when self-hosting costs €4–12.
- **The failure mode to avoid is Jasper** ($120M → ~$35–55M ARR, −53%, when ChatGPT made
  the capability free): thin wrapper, no accumulated state. The style/brand-learning
  layers are exactly the accumulated state that inoculates against this.
- **DIY costs MORE than the product would:** the viral stack (Claude Max $100–200 +
  ElevenLabs $22 + Submagic $20–40 + Higgsfield $39–99) ≈ **$181–361/mo**, with credit
  ceilings (Higgsfield $99 Ultra ≈ 51 Veo videos) and Claude Max throttling on a full
  agentic day. A $99–199 product undercuts DIY 2–4x while erasing the "5 subscriptions"
  complaint.
- Joseph himself monetizes via a **$97/mo course** (~$48k/mo est., 496 members) selling
  the SKILL — the "just do it for me" product lane is empty.
- The one genuine residual threat: an incumbent (Submagic/Captions/Descript) productizing
  the 6 steps first.

## 2.4 The buyer flips: creator/founder/coach, not the editor

- Finished-video AI prices **3–7x** utility AI to the same pool (Argil Pro $149 vs
  Submagic $14–60), and the finished-video products are the nine-figure ones: **HeyGen
  ~$200M ARR** (100k+ customers), **Synthesia $146M ARR** ($4B valuation) — utilities stay
  sub-$10M.
- The displaced spend is real: $100–500 per short WITH motion graphics; founder-brand
  agencies charge $1,500–5,000/mo retainers; 2D motion graphics run **$4,000–8,500 per
  minute with 4–6 week turnaround** — the animation step is objectively the most expensive,
  slowest link, which is why automating it is the wedge worth the most money.
- Serviceable base: ~100k editing-outsourcing podcasts + 145.5k active coaches + the
  founder/LinkedIn creator core.
- **$100k MRR = ~555 customers at ~$180 blended ARPU** — a bar already cleared by
  Submagic ($667k MRR, 13 people) and Creatify ($9M ARR in 18 months) in this category.

## 2.5 Moat ranking (most → least defensible)

1. **Editable-project assembly** — every incumbent structurally avoids it (cloud SaaS
   can't ship "free local rendering on your Adobe license" without killing their own
   metered-render revenue). Opus's captions "cannot be edited in Premiere" even via XML.
2. **Style-learned captions** — competitors sell 20+-style LIBRARIES; learning from YOUR
   finished project is absent from the market. Real accumulated state (anti-Jasper).
   Caveat: learned once ≠ reinforced daily — add a performance-feedback loop to deepen it.
3. **Brand-learned animation** — the generation is a commodity API; the sticky part is
   only the accumulated brand profile. Least reliable layer (3–5x iterations/usable clip).
4. **Edit-planning/retention logic** — an LLM call today; Captions has already trained a
   dedicated pacing/attention model. Compounds only if you capture retention-performance
   data.
5. **Clip/raw-cut** — commodity: Opus owns it; Adobe's "Quick Cut" (Firefly, Apr 2026)
   does raw→first-cut natively.

**Human-in-the-loop is the honest product, not a compromise:** 71% of creators use AI for
first drafts then refine; hybrid workflows post the highest ROAS (4.1x); video-gen needs
3–5x iterations per usable clip. The mockup-approval-before-animating gate is correct —
and it's also the cost gate that prevents wasted paid video-gen.

**Biggest strategic risk:** Adobe is collapsing the pipeline into Premiere/Firefly
natively (Quick Cut, Kling 3.0 in Firefly, Firefly AI Assistant orchestrating CC apps).
The durable defensibility is the per-editor STYLE/BRAND data + local economics, not the
pipeline shape itself.

## 2.6 The build sequence (judge's recommendation, corroborated by the moat report)

| Step | Weeks | What ships | COGS |
|---|---|---|---|
| 0 | 0–4 | **Clip + captions** (already built) as the $29–49/mo flat utility — capture the viral window NOW, start accumulating style profiles | ~$0.05/video |
| 1 | 4–8 | **Edit-plan AI** (line-by-line: animation vs pure captions) | ~$0 |
| 2 | 8–14 | **Local AE assembly** — everything lands on an editable timeline | ~$0 |
| 3 | 14–20 | **Design mockups** — brand from references → on-brand stills + approval UI | $1–2/video |
| 4 | 20–30 | **Animation** — approved mockups → 5s scenes, cheap models default, metered credits, never the host's face | $5–13/video, metered |
| 5 | post-PMF | Premiere export (widens TAM beyond AE), agency multi-seat | — |

**Pricing architecture (the load-bearing rule: generation is NEVER flat-unlimited):**
- Software-only (editor buyer): **flat $29–49/mo** — safe, no video-gen COGS.
- Creator **$99/mo** (~4–8 shorts, cheap models, metered), Founder/Pro **$199–299/mo**
  (8–12 shorts — replaces a $2–5k retainer at ~10x savings; realistic margin 35–55%, not
  the optimistic 60–68%, so caps must be firm), Agency **$499/seat**.
- Generation billed as credit-passthrough at ~1.3–1.5x wholesale, or BYO-key for
  technical editors/agencies. Premium models always paid overage.

## 2.7 Top 3 risks

1. **Incumbent productizes the 6 steps first** → ship the two moats cloud SaaS won't copy
   (editable local project + own-license economics) inside the viral window; plant the
   style-learning state now.
2. **Animation COGS blowout** (retries + appetite → $135–390/mo/user) → metered/BYO
   always, cheap-model default, mockup-approval before any paid generation, firm caps.
3. **Content policy + latency break "one button"** → generate only abstract/explainer
   b-roll (never the host's face), parallelize on paid API, set the "minutes, not
   instant" expectation honestly.
