# Mythkin

*What monster hides in your name?* Created by **Drane**.

Type a name and Mythkin summons the one creature that belongs to it: a chunky, pixel-rendered 3D monster standing on a little night-time diorama, breathing, blinking, watching your cursor and reacting when you poke it. The same name always gives the same monster; **reroll** gives the same name a new roll.

Version 5 replaces every earlier generator and renderer. The design spec is [docs/v5-design.md](docs/v5-design.md).

## How it looks

- **Pixel 3D.** Monsters are real 3D models (toon-shaded) rendered at low resolution and scaled up as chunky pixels, with a one-pixel outline, a dark rim around the creature and a hazed background so it always reads clearly.
- **Anatomy.** Big expressive heads on egg bodies with twig, gangly, tentacle, stub or wing arms (0–6) and many leg types. Horns, ears, tails, wings, headwear, body wear and dangling charms.
- **Skin.** Smooth, scales, fur, bark, stone, slime, feathers or stitched patches, built into the shape of the creature, plus wear (grime, chips, cracks).
- **Rarity films.** Common → Uncommon → Rare → Epic → Legendary → Mythic → Forbidden. Each tier unlocks surface "films" that slide across the body as it turns: soap-bubble rim, patina, glowing veins, colour-flip lacquer, rainbow ribbon, hot-coal crackle, oil slick, chrome, cut gem, prism, glass, magic dust. Higher tiers can blend two films; some add glow, glitch or shadow.
- **Dioramas.** Fourteen mythologies flavour the costume and the little world: terrain, props, skyline, sky (night, dusk, aurora, nebula, mist, storm, cosmic, void) and an animated moon.
- **Voice.** Creature gibberish synthesized in the browser (muted until you turn sound on). Bigger monsters sound deeper; temperament changes the rhythm.

## Using it

- **Summon:** type a name → a short rune ritual → the monster appears through a random transition (dissolve, poof, ground, portal, whip, mosaic).
- **Dice:** summon a random name.
- **Reroll:** same name, new roll (#2, #3…).
- **Browse:** swipe the name plate (or ‹ ›, or the arrow keys) through your recent summons, kept only on your device.
- **Share:** a trading card (portrait or square) with a QR code that opens the exact monster, plus a copyable link (`?v=5&n=…&r=…`). Older v1–v4 links still open their name in v5.
- **Play:** drag to spin, tap to poke, move the cursor and it watches you.

Names never leave the device unless you share a link.

## Development

```bash
npm install
npm run dev          # app at http://localhost:5173
npm test             # genome determinism/variety + share links
npm run typecheck
npm run build        # single-file build in dist/
```

`/prototype.html` (dev server only) is the design review page: a 20-monster contact sheet, the rarity film / skin / wear applicator, a transition picker and a voice test. `npm run review:v5` and `npm run review:app` capture screenshots over Chrome DevTools (start Chrome with `--remote-debugging-port=9351`).

Code: `src/v5/` is the engine (genome, anatomy, relief, effects, diorama, sky, animation, voice, stage); `src/app/` and `src/App.tsx` are the interface.

The designs are **Mythkin interpretations, not historical or religious authority**; mythologies are flavour labels.
