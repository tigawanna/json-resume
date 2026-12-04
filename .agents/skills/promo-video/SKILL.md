---
name: promo-video
description: >-
  Render and edit the CraVfted HTML/GSAP promo in marketing/cravfted-promo.
  Use when changing promo copy, timing, frames, FFmpeg output, MOTION.md, or
  marketing/cravfted-promo assets. Do not use for the product landing page or
  dashboard UI.
---

# Promo video

Source: [nexu-io/openmotion](https://github.com/nexu-io/openmotion). The product
promo is `marketing/cravfted-promo/` — HTML + CSS + a GSAP timeline. No video
editor, API keys, or per-render cost.

## Current cut

- `marketing/cravfted-promo/dist/cravfted-promo-v2.mp4` — 30 s, 1920×1080, 24 fps, silent. Flow from "Let's get started" through pasting the job description, tailoring, and export.
- `marketing/cravfted-promo/dist/cravfted-promo.mp4` — first cut, 24 s, reference only.

## Render

From the repo root:

```bash
cd marketing/cravfted-promo
node render.mjs
```

Seeks the timeline frame by frame in Playwright Chromium, writes JPGs to `frames/`, then encodes with FFmpeg into `dist/cravfted-promo.mp4`.

Spot-check without a full render (`seconds × 24`; frame 150 ≈ 6.25 s):

```bash
PREVIEW_FRAMES=24,150,260 node render.mjs
```

## What to edit

| Change                     | File                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------ |
| On-screen words            | `marketing/cravfted-promo/index.html`                                                |
| Colors, fonts, spacing     | `marketing/cravfted-promo/assets/styles.css` (tokens from `apps/web/src/styles.css`) |
| Timing, order, animation   | `marketing/cravfted-promo/timeline.js` (absolute seconds)                            |
| Shot list / open decisions | `marketing/cravfted-promo/MOTION.md`                                                 |

Then rerun `node render.mjs`.

## Assets

From this repo: `apps/web/public/logo.svg`, `apps/web/public/icons/*.svg`, dark-theme CSS variables, DM Sans / DM Serif Display, and screenshots copied into `marketing/cravfted-promo/assets/screens/` so renders do not depend on the app build.

The master is 16:9, silent, with no URL/CTA unless you add them.
