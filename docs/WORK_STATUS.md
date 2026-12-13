# Mythkin work status — 13 December 2026

## Current state: v5 complete

The v5 pixel-3D redesign ([spec](v5-design.md)) is built and wired into the app. Every earlier generator and renderer has been removed: v1–v4, the painted cutouts and the GLB sculpt pipeline. Old v1–v4 share links open their name in v5.

- Engine: `src/v5/` (genome, anatomy, relief, effects, diorama, sky, animation, voice, stage).
- Interface: `src/App.tsx` and `src/app/` (summon ritual, random transitions, recent-summon browsing, share sheet with trading card and QR, sound toggle).
- Dev review page: `/prototype.html` (dev server only).

## Verified (13 Dec 2026)

- `npm run typecheck`, `npm test` and `npm run build` pass.
- `npm run review:app` in headless Chrome passes at 1440×900 and 390×844 with no console errors. It covers intro, summon, reroll, share sheet, browse and a shared link, and checks that controls fit the viewport and the stage has height.

## Final fixes in this pass

- The stage container collapsed to 0 px in the app, so no monster showed. `Stage` no longer overrides an already positioned container.
- On phones the summon row overflowed (about 520 px at a 390 px width). The dock column and input now shrink.
- The camera frames the monster above the dock (`Stage.setBottomInset`), so the name plate no longer covers it.
- Share waits for a running transition to finish, so the card art is never a half-finished transition.

## Local-only material (git-ignored)

`archive/pre-v5/` (old sources, tests, tools and design docs), `mythkin monsters/`, and the reference images `1.png`–`4.png`.
