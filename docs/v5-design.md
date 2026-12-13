# Mythkin v5 — pixel-3D monster redesign

Decided with the user on 2026-12-12. Replaces every earlier generator and renderer (v1–v4, painted cutouts, Minotaur GLB sculpt pipeline). Visual targets: `1.png`–`4.png` in the repo root, and the rendering approach of https://headdds.alxxvine.com/. Take the approach only, not its assets or characters.

## Look
- Real Three.js 3D, rendered to a low-res target and upscaled with nearest-neighbour filtering. Chunky: the monster is about 90–110 px tall in render pixels.
- Soft, rounded primitives (spheres, capsules, lathe/tube shapes), never boxy. 2–3 step toon shading, dark outline, light ordered dithering, small quantised palette.
- Silhouette: big expressive head (~40% of height), soft egg/bean torso, thin bony limbs with claw hands and feet.
- Palette: fully random but harmonious. Skin hue comes from tuned harmony rules (any hue), plus 1–2 accent colours for costume and charms.

## Generation
- Input is a name, which gives a deterministic seed. A reroll adds a salt. The share link encodes name + salt + version 5.
- A mythology (keep all 14) chooses costume motifs, accent colours and diorama props. Body and face parts mix freely and are not locked to species.
- Rarity tiers are kept: COMMON → UNCOMMON → RARE → MYTHIC → FORBIDDEN. Higher tiers unlock wilder mutations (giant eye, extra jaw, halo, glowing eyes, gold trim).
- Face: wide but always readable. 1–5 eyes (round, slit, cyclops, triad), varied pupils. Mouths: toothy grin, fangs, crooked teeth, long tongue, beak, skull jaw.
- Anatomy variants: ears, fins and frills; tails (thin, tufted, spade, serpent, leaf); wings (bat, feather, insect); extra arms; leg types (twig, hoof, bird, serpent lower body, floating).
- Costume: headwear (crowns, halos, crescents, antlers, masks, skull helmets), body wear (loincloths, sashes, collars, scarves, cloaks, belts), dangling charms (talismans, bells, beads). No held items.

## Motion
- Idle: breathing squash and stretch; spring-driven secondary motion on head, ears, tongue, tail and charms.
- Random blinks and glances. Eyes and then the head track the cursor or finger.
- Personality fidgets chosen by temperament: tongue flick, scratch, sway, tail swish, shiver, wing flap.
- Poke: springy squash, a brief reaction face, and a sound.
- Camera: drag to spin; on release it springs back to a 3/4 front view. Respect reduced motion.

## Scene and UI
- A small round pixel ground island per mythology with 3–6 props, swaying grass and ambient particles (fireflies, embers, sand, snow). Dark night surroundings.
- Caption: name + mythology + rarity tag in a pixel font. No info sheet or lore panel.
- Kept: share link + QR, trading card export, summon ritual animation.
- Sound: synthesised per-monster squeaks and growls, varied in pitch and timbre, muted by default with a speaker toggle.

## Delivery
1. Prototype: the new renderer plus ~12 sample monsters on a review page. The user approves the look.
2. Full build: wire up the generator and UI, delete the old generators, renderers, assets and tests. Old v1–v4 share links regenerate as v5 from the same seed.

## Revision 1 (2026-12-12, after the first prototype review)
Feedback: too many round heads and open mouths, every monster had 2 arms and 2 legs, the moon never changed, and there were too few dioramas.
- Heads: added box, wedge, flat, long, muzzle (with nostrils) and mask. The head surface is now a superellipse with taper. Round-family heads are about 36%.
- Mouths: added closed styles (line, smirk, stitched, tusks) and pout. Grin, fangs, crooked and skull mouths rest closed half the time. About 60% of mouths now rest closed.
- Arms: twig, gangly, tentacle, stub, wing-arms or none, in counts of 0, 2, 4 or 6. Hands: claw, mitten, long, pincer, blade.
- Legs: added quad, spider (6), octopus tentacles, pogo and tripod.
- Rarity: 7 tiers (Common, Uncommon, Rare, Epic, Legendary, Mythic, Forbidden), each with its own aura. Epic: sparkles. Legendary: gold motes, ground ring and gilded horns. Mythic: prismatic shimmer. Forbidden: void palette, blood eclipse and glitching. Shiny is a 1/40 variant at any tier.
- Scene: 7 terrains (disc, stone plinth, rocky ledges, pond, giant stump, crystal, terraces), plus ground decorations.
- Skies: night, dusk, aurora, nebula, mist, storm (rain and lightning), cosmic, void. Skyline silhouettes: hills, mountains, forest, ruins, spires. Drifting clouds, twinkling stars and shooting stars.
- Moons: full, crescent, half, gibbous, blood, blue, ringed, twin, eclipse. Drawn in a shader with craters and a pulsing halo. The moon colour tints the rim light, and the backdrop is locked to the camera so the moon is always in frame.

## Revision 2 — rarity effects, transitions, creature voice (prototype)

**Effects** (`src/v5/effects.ts`): shader layers injected into cloned monster materials (eyes skipped).
Glow (pulsing back-face shell) · Shimmer (sweeping sheen) · Rainbow (hue flow) · Holo (view-angle foil) ·
Metallic (tinted env sheen) · Crystal (faceted, translucent edges) · Ghost (see-through, flickers) ·
Glitch (RGB-split slice bursts) · Shadow (darkened body, burning rim). Tiers unlock pools:
RARE 60% glow · EPIC shimmer|metallic (+30% glow) · LEGENDARY holo|crystal (+glow|shimmer) ·
MYTHIC rainbow (+shimmer|glow) · FORBIDDEN glitch|shadow (+ghost|glow) · shiny adds shimmer.
The prototype has an applicator to toggle any effect on the current monster.

**Transitions** (`Stage.setGenome(g, kind)`): the outgoing scene renders to a second target and the post
shader composites both, all under 1 s: dissolve (2px crumble outward from the monster) · poof (smoke
cloud hides the swap) · ground (sinks, iris, springs up) · portal (spin into a ring, spin out) · whip
(smeared pan) · mosaic (pixel blocks grow and shrink). The newcomer arrives with a squash "pop".
Reduced motion swaps instantly. The final pick is pending the user's choice.

**Voice** (`src/v5/voice.ts`): creature gibberish. Syllables are a buzzy source through three gliding
vowel formants, with throat rasp, vibrato, breath and consonant clicks, a growl waveshaper, a night-air
reverb and a compressor. Pitch and formants follow body size; tempo and contour follow temperament;
each monster has its own three-vowel "accent" from its seed. Cues: babble, chirp, giggle, squeak,
chitter, growl, grunt, yawn, slurp, hop.

## Revision 3 — rarity reveals (2026-12-13)

- Each rarity has its own entrance, played once after the summon transition: a pixel-sprite overlay (`src/app/RarityReveal.tsx`, sprites in `src/app/revealSprites.ts`) drawn on a low-res canvas with a Bayer-dithered fade, anchored to the monster's projected head and feet (`Stage.focus()`), and a synthesized fanfare (`Voice.fanfare`). Lengths run from about 1.1 s (Common) to 3.1 s (Forbidden). Shiny adds glitter on top. Reduced motion skips the sprites; the fanfare follows the sound toggle.
- The stage frames the monster between the headline/name plate insets (`Stage.setInsets(top, bottom)`), so the intro headline no longer overlaps the creature.
