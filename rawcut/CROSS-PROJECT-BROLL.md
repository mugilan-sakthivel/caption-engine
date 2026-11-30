# Cross-project b-roll data (append-only)

Measured from his real reels via `engine/measure_broll.jsx` / `measure_multi.jsx`.
Testing projects excluded (asvak ymf, Newest Viral Editing Style, Credit score).

## 2026-07-18 — 5 real reels, 127 b-roll layers
Sources: loyola/RAW CUT-Comp 1 (124s), Muse ai/RAW CUT-Comp 2 (49s), Muse ai/ROUGH CUT 2
(53s), cursur google update/Comp 1 (120s), ae_pre_extract/intro (28s).

| metric | value |
|--------|-------|
| duration median | **2.6s** |
| duration mean | 3.4s |
| p25 / p75 / p90 | 1.5s / 4.0s / 5.1s |
| ≤5s | 88% |
| ≤3s | 61% |
| image : video | 14% : 86% |
| layout CENTRE | 92% |
| layout TOP (split) | 5% |
| layout BOTTOM (split) | 3% |

Per-reel raw (count inflated by raw-cut A-roll pieces; durations/layout are the reliable signal):
- RAW CUT - Comp 1: median 2.9s, centre-dominant, hook 22s top-split
- RAW CUT - Comp 2: median 2.4s
- ROUGH CUT 2: median 3.1s
- cursur/Comp 1: median 1.4s (fast-cut style)

### Takeaways baked into BROLL-RULES.md
1. b-roll length target 2–4s, cap 5s (hook exempt).
2. 90%+ centre-card on black; split only hook + one evidence beat.
3. ~1 in 7 b-rolls is an image.

### RAW CUT - Comp 1 specific layout numbers (the match target)
- Centre-card scale ≈ fit-to-width (45–76% for hi-res screen recordings; ~100% for
  a 1080-wide crowd clip). Position y≈0.44–0.51.
- Hook (Loyola): TOP y≈0.17, scale 155% (fills top half wide), 22.4s, face below.
- Evidence (Bharuch): TOP y≈0.22 + BOTTOM y≈0.77, each 2–5s.
