# Mythkin

*What monster hides in your name?* Created by **Drane**.

**Try it: [mythkin-eta.vercel.app](https://mythkin-eta.vercel.app/)**

![Mythkin's intro screen: "What monster hides in your name?" above a horned purple mascot at dusk](docs/screenshots/hero.png)

Type a name and Mythkin summons the one creature that belongs to it: a chunky, pixel-rendered 3D monster standing on a little night-time diorama, breathing, blinking, watching your cursor and reacting when you poke it. The same name always gives the same monster; **reroll** gives the same name a new roll.

## About

Mythkin is a small browser toy about the old idea that a name holds power. Every name hides exactly one monster, and Mythkin is the ritual that calls it out.

There is no database and no server. The name you type is turned into a seed, and that seed deterministically picks everything about the creature: its mythology, body, face, skin, costume, rarity, the little world it stands in, even the pitch of its voice. Type the same name anywhere, on any device, and the same monster appears. Share links carry the normalized name and reroll number of each creature in the recipe. Card links also open the foil viewer.

Each monster is a real 3D model built on the fly, then rendered at low resolution and scaled up as crisp pixel art, so it reads like a hand-made sprite but can turn, breathe and react. Fourteen mythologies (Greek, Norse, Egyptian, Japanese, Filipino, Celtic, Slavic and more) flavour the costumes, props and scenery, and seven rarity tiers, from Common to Forbidden, unlock rarer finishes.

Generation happens in your browser. The URL and the QR code on an exported card contain the names used, including the partner in a fusion.

## How it looks

![Eight Mythkin monsters across rarity tiers, from Mythic to Uncommon, each on its own diorama](docs/screenshots/gallery.png)

- **Pixel 3D.** Monsters are real 3D models (toon-shaded) rendered at low resolution and scaled up as chunky pixels, with a one-pixel outline, a dark rim around the creature and a hazed background so it always reads clearly.
- **Anatomy.** Big expressive heads on egg bodies with twig, gangly, tentacle, stub or wing arms (0–6) and many leg types. Horns, ears, tails, wings, headwear, body wear and dangling charms.
- **Skin.** Smooth, scales, fur, bark, stone, slime, feathers or stitched patches, built into the shape of the creature, plus wear (grime, chips, cracks).
- **Rarity films.** Common → Uncommon → Rare → Epic → Legendary → Mythic → Forbidden. Each tier unlocks surface "films" that slide across the body as it turns: soap-bubble rim, patina, glowing veins, colour-flip lacquer, rainbow ribbon, hot-coal crackle, oil slick, chrome, cut gem, prism, glass, magic dust. Higher tiers can blend two films; some add glow, glitch or shadow.
- **Dioramas.** Fourteen mythologies flavour the costume and the little world: terrain, props, skyline, sky (night, dusk, aurora, nebula, mist, storm, cosmic, void) and an animated moon.
- **Voice.** Creature gibberish synthesized in the browser (muted until you turn sound on). Bigger monsters sound deeper; temperament changes the rhythm.
- **Rarity reveals.** Every tier gets its own entrance: a pixel-sprite animation over the stage and a matching synthesized fanfare. Common kicks up dust, Uncommon a gust of leaves, Rare ringing bells, Epic a rune circle and lightning, Legendary gold rays, a crown and a coin shower to brass and timpani, Mythic prism rings and rainbow feathers to a harp and choir, and Forbidden cracks the ground and opens a giant eye to a reversed swell and heartbeats. Shiny monsters add glitter. Reduced-motion turns the sprites off.

## Using it

<table>
  <tr>
    <td width="68%"><img src="docs/screenshots/desktop.png" alt="Desktop view: Basil, a Legendary Celtic monster with antlers, above the name plate and summon controls"></td>
    <td width="32%"><img src="docs/screenshots/mobile.png" alt="Phone view: Amara, a Mythic African monster, with the name plate, summon box, reroll and share buttons"></td>
  </tr>
  <tr>
    <td align="center">Desktop</td>
    <td align="center">Phone</td>
  </tr>
</table>

- **Summon** a name or use the die for a surprise. The opening mascot is a preview and stays out of your album.
- **Feed** throws an apple to the monster. Watch it take a bite and react according to its personality. Drag to spin or tap to poke.
- **Fuse** with a saved roll or type a partner’s name. The first monster keeps its face, body, rarity and world. Its partner contributes colors, skin, wings, tail, voice and temperament. Fuse again to replace the partner or restore the original. Both originals stay intact.
- **Reroll** changes the first monster’s roll and keeps its fusion partner. Swipe the rarity plate or use the arrow keys to browse recent summons.
- **Share** opens the card studio. Pick a pose, angle, shape and frame. Tilt with a pointer, touch or arrow keys. Flip for field notes, colors and traits. The URL and QR code open the interactive viewer with these settings. Downloads and image shares are PNGs of the front.

<p align="center"><img src="docs/screenshots/card.png" width="360" alt="Trading card for Hiro, a Legendary Persian monster with stone skin and a chrome film, with a QR code that opens Hiro on the live site"></p>
<p align="center"><em>A share card. The QR code opens this exact monster.</em></p>

## Collect monsters

- Swipe across **Daily pack** to tear the foil, flick through the cards and scratch the coating off the final pull. The buttons also work without gestures. All three cards enter your album when you open the wrapper. The daily selection changes at local midnight.
- Pick a mythology and choose **Free pack** to discover three more creatures from that tradition. You can also leave it on **Surprise me**.
- **Album** remembers summons, rolls and fusions in this browser. Search for either partner, filter by mythology or rarity, sort by name or rarity, and star favorites. Select a portrait to bring back its exact roll.
- **Stamps** tracks eight collecting goals and all fourteen mythologies. Select a discovered mythology to see its entries.

Clearing site data removes your album and favorites. Save a link to keep a roll outside the album.

## Development

```bash
npm install
npm run dev          # app at http://localhost:5173
npm test             # genome, links, collection, fusions and frames
npm run typecheck
npm run build        # single-file build in dist/
npm run review:play  # pack, feeding, fusion and album replay
npm run review:pack  # use an isolated test profile, resets its album
```

`/prototype.html` (dev server only) is the design review page: a 20-monster contact sheet, the rarity film / skin / wear applicator, a transition picker and a voice test. `npm run review:v5` and `npm run review:app` capture screenshots over Chrome DevTools (start Chrome with `--remote-debugging-port=9351`).

Version 5 replaced every earlier generator and renderer; the design spec is [docs/v5-design.md](docs/v5-design.md).

Code: `src/v5/` is the engine (genome, anatomy, relief, effects, diorama, sky, animation, voice, stage); `src/app/` and `src/App.tsx` are the interface.

The designs are **Mythkin interpretations, not historical or religious authority**; mythologies are flavour labels.

### Checking the summon experience

With an isolated review browser and the dev server running, run `node tests/v5-switches.mjs`. Set `APP_URL` (default `http://127.0.0.1:5199/`) and `CDP_PORT` (default `9351`) to match the review session. The benchmark uses the development stage hook and reports preparation times separately from the animation. It exercises 100 switches, checks actor ownership and cache bounds, and samples geometry and shader counts. Use this same isolated profile for the play, pack and app reviews. The app review also checks touch and keyboard tilt, card links, square format and reduced motion.
