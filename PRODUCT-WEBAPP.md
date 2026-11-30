# Raw Cut + Captions as a web product — architecture thinking (2026-07-23)

The ask: creators upload raw clips on a website, pay, and get back a **ZIP with a
.aep project + a Footage folder containing their original clips untouched** (no
re-encode, byte-identical). Captions as the second SKU on the same rails.

## The one hard fact that shapes everything

**A .aep can only be written by real After Effects.** The format is proprietary
RIFX, undocumented; the XML path (.aepx) is dead in modern AE. Every "AE
automation" product (nexrender, Plainly, Templater) ultimately drives a real AE
instance. So the product needs at least one machine running licensed AE — a
"project worker". Everything else (ASR, story pass, cut engine) is plain
Python + LLM calls and can run anywhere.

Licensing reality: `aerender` render-only nodes are free, but that covers
RENDERING only — authoring a project needs a full AE seat (~$20–25/mo per
concurrent worker). Companies like Plainly run AE in the cloud commercially, so
the model is viable; at our scale one seat is enough for a long time.

## Architecture (MVP)

```
Browser ── multipart presigned upload ──> Cloudflare R2 (zero egress fees)
   │                                          │
Next.js on Vercel  ──> jobs table (Supabase Postgres) <── worker daemon polls
   │  (status page shows per-stage receipts)  │
   │                                          ▼
   │                    Mac worker (Mugilan's machine first; MacStadium later)
   │                      1. download clips, checksum
   │                      2. asr.py  (whisper local = $0; Scribe if credits)
   │                      3. story pass (gpt-5.5) — beat map + receipts
   │                      4. cut.py  (VAD/retake/verify — pure local)
   │                      5. AE: build comp, import from Footage/, save .aep
   │                      6. VERIFY: re-scan built comp vs cuts.json
   │                      7. package ZIP (store-mode, no compression), upload
   ▼                                          │
Download page  <───────── delivery ZIP in R2 ─┘
```

- **Uploads never touch the web server** — GBs go direct to R2 via presigned
  multipart (resumable). COGS on bandwidth ≈ 0 because R2 egress is free.
- **AEP portability**: import footage from the job's `Footage/` dir and save the
  .aep NEXT to it before zipping — AE auto-relinks relative paths when the user
  opens it anywhere. Worker should run the oldest AE version target users have
  (AEPs don't open backward).
- **The status page IS the receipts system** we built today: per-stage artifacts
  (transcripts, beat map with dropped_beats, cut list) shown live. That's the
  trust story AND the debugging story. v2: let the user toggle beats before the
  AEP build.

## Reliability model (what today proved + what's left)

Proven today: ASR fallback + coverage gates, story validation, stale-cache
guards, dims carry-through — full pipeline green with the paid ASR at 0 credits.
Left for product: AE watchdog (timeout → screenshot → relaunch → retry once →
fail loud), post-build comp verification, per-stage retry from persisted
artifacts, dead-letter alerts (WhatsApp/Telegram to us). Every job either
delivers a VERIFIED AEP or fails with a visible reason — no silent bad output.

## Unit economics (per ~10-min-raw job)

- ASR: $0 (local whisper on the Mac worker) or ~$0.07 Scribe
- Story + semantic passes (gpt-5.5): ~$0.05–0.15
- Bandwidth/storage: ~$0.02 (R2, transient)
- AE worker time: 2–5 min; $0 on owned hardware (~$0.30 on MacStadium)

→ COGS well under $0.50/job. Market anchors (Submagic/Opus): $30–50/mo. Pricing
to test: $5–9 per video or ~$29/mo for 15 videos. Margin is healthy either way.

## Build order

1. **Green streak first**: 5 more real recordings through the local pipeline
   with zero manual saves (this is the current phase).
2. Extract a job-runner CLI: input = folder of clips + config; output = delivery
   folder with receipts. (rawtest_setup.jsx already proves comp-from-files.)
3. Worker daemon (launchd on the Mac) + Supabase jobs + R2 buckets.
4. Next.js: upload → live receipts → download. Razorpay/Stripe credits.
5. Private beta, 5 creators, watch every job's receipts. Then captions SKU
   (same rails; rendering can use free aerender render-only nodes).

Steps 2–4 are roughly 2–3 focused weeks. The moat isn't the web app — it's the
cut quality (his measured editing profile + beat-map story pass) and the
receipts-everywhere reliability, which competitors' "AI editors" don't do.
