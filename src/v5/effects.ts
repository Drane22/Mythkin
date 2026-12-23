import * as THREE from 'three';
import type { Rig } from './rig';
import type { EffectKind, ExtraKind, FilmKind, Genome, Rarity, SkinKind } from './types';

/*
 * Monster surfaces, in two layers injected into cloned toon materials:
 *
 * 1. Paint (every monster): mottled albedo, a skin type (scales, fur, bark, stone, slime, feathers, patches)
 *    and wear (grime pooling low, chipped edges, hairline cracks). Patterns live in the monster's own
 *    space, scaled to its height, so they stick to the body and stay chunky at any size.
 *
 * 2. Rarity films (after the idea in HEADDDS): sheens driven by the head's *turn* relative to the camera,
 *    so foil, glints and colour slide across the body as it looks around or you drag it. Each tier sets
 *    an amplitude (how strong) and a chroma (how much rainbow); two films can blend.
 */

export const FILMS: FilmKind[] = ['bubble', 'patina', 'veins', 'flip', 'ribbon', 'crackle', 'oil', 'chrome', 'gem', 'prism', 'glass', 'dust'];
export const EXTRAS: ExtraKind[] = ['glow', 'glitch', 'shadow'];
export const EFFECTS: EffectKind[] = [...FILMS, ...EXTRAS];
export const SKINS: SkinKind[] = ['smooth', 'scales', 'fur', 'bark', 'stone', 'slime', 'feathers', 'patched'];

export const TIER_FX: Record<Rarity, { amp: number; chroma: number; films: FilmKind[] }> = {
  COMMON: { amp: 0, chroma: 0, films: [] },
  UNCOMMON: { amp: 0.36, chroma: 0, films: ['bubble', 'patina'] },
  RARE: { amp: 0.5, chroma: 0.1, films: ['veins', 'flip'] },
  EPIC: { amp: 0.62, chroma: 0.5, films: ['ribbon', 'crackle'] },
  LEGENDARY: { amp: 0.78, chroma: 0.75, films: ['oil', 'chrome'] },
  MYTHIC: { amp: 0.9, chroma: 0.9, films: ['gem', 'prism', 'glass'] },
  FORBIDDEN: { amp: 1, chroma: 1, films: ['dust'] },
};
/** The tier each film belongs to (for labels and for previewing a film at its home strength). */
export const FILM_HOME = Object.fromEntries(
  (Object.entries(TIER_FX) as [Rarity, (typeof TIER_FX)[Rarity]][]).flatMap(([t, v]) => v.films.map((f) => [f, t])),
) as Record<FilmKind, Rarity>;

const isFilm = (k: EffectKind): k is FilmKind => (FILMS as string[]).includes(k);

export interface FxContext { camera: THREE.Camera; pointer: THREE.Vector2 | null }
/** dispose(keep) frees the look's materials, except those keep() claims (the stage pins compiled shaders that way). */
export interface FxHandle { update(dt: number, t: number, ctx?: FxContext): void; dispose(keep?: (m: THREE.Material) => boolean): void; kinds: EffectKind[] }

const COMMON = /* glsl */ `
uniform float uTime; uniform vec3 uFxTint; uniform float uFxGlitch; uniform float uWear;
// Per-material skin (0 smooth or not skin, 1 scales … 7 patched) and the shadow extra: uniforms, not defines, so every monster shares one compiled program.
uniform float uSkin; uniform float uShadow;
uniform mat4 uFxRoot; uniform float uFxScale;
varying vec3 vFxPos; varying vec3 vFxView; varying vec3 vFxNormal;
float fxHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float fxNoise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fxHash(i), fxHash(i + vec3(1,0,0)), f.x), mix(fxHash(i + vec3(0,1,0)), fxHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fxHash(i + vec3(0,0,1)), fxHash(i + vec3(1,0,1)), f.x), mix(fxHash(i + vec3(0,1,1)), fxHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Distances to the square and diagonal faces of a warped body-centred cubic
// lattice. Analytic seams avoid a 27-neighbour search for each of two films.
vec2 fxCracks(vec3 p) {
  p += 0.18 * sin(p.yzx * 2.3 + cos(p.zxy * 3.1));
  vec3 a = fract(p + 0.5) - 0.5, b = fract(p) - 0.5;
  vec3 d = dot(a,a) < dot(b,b) ? a : b;
  vec3 q = abs(d);
  float edge = min(0.5 - max(q.x, max(q.y, q.z)), (0.75 - q.x - q.y - q.z) * 0.57735);
  return vec2(edge, fxHash(floor((p - d) * 2.0 + 0.5)));
}`;

const VERT = /* glsl */ `
#include <project_vertex>
#ifdef FX_CAVITY
vFxCavity = cavity;
#endif
vFxPos = (uFxRoot * modelMatrix * vec4(transformed, 1.0)).xyz / uFxScale;
vFxView = mvPosition.xyz;
vFxNormal = normalize(normalMatrix * objectNormal);`;

/** Per-vertex cavity from relief.ts (absent attributes read as 0 = neutral). */
const CAVITY_VERT = /* glsl */ `
#ifdef FX_CAVITY
attribute float cavity; varying float vFxCavity;
#endif`;
const CAVITY_FRAG = /* glsl */ `
#ifdef FX_CAVITY
varying float vFxCavity;
#endif`;

/** Albedo paint: runs right after the base colour is known, before lighting. */
const PAINT = /* glsl */ `
#include <color_fragment>
#ifdef FX_PAINT
{
  vec3 p = vFxPos;
  float k = 1.0;
  // Mottling: soft, hand-painted unevenness.
  k *= 0.86 + 0.28 * (fxNoise(p * 11.0) * 0.65 + fxNoise(p * 23.0) * 0.35);
#ifdef FX_CAVITY
  // Relief (relief.ts) writes a cavity value per vertex: -1 deep in a groove, +1 on a proud ridge.
  // Colour follows the sculpted surface: crevices darken, ridges catch a little light.
  float cav = clamp(vFxCavity, -1.0, 1.0), cav01 = cav * 0.5 + 0.5;
  k *= 1.0 + 0.1 * cav;
#else
  float cav = 0.0, cav01 = 0.5;
#endif
if (uSkin == 1.0) {
  k *= mix(0.72, 1.1, cav01);
}
if (uSkin == 2.0) {
  k *= mix(0.62, 1.12, cav01) * (0.9 + 0.2 * fxNoise(vec3(p.x * 34.0, p.y * 6.0, p.z * 34.0)));
}
if (uSkin == 3.0) {
  k *= mix(0.5, 1.06, smoothstep(-0.8, 0.6, cav)) * (0.94 + 0.12 * fxNoise(vec3(p.x * 30.0, p.y * 5.0, p.z * 30.0)));
}
if (uSkin == 4.0) {
  k *= mix(0.5, 1.08, smoothstep(-0.9, 0.7, cav)) * (0.93 + 0.14 * step(0.6, fxHash(floor(p * 40.0))));
}
if (uSkin == 5.0) {
  k *= mix(0.8, 1.08, cav01) * mix(1.0, 0.8, smoothstep(0.45, 0.0, p.y));
}
if (uSkin == 6.0) {
  k *= mix(0.66, 1.1, cav01);
}
if (uSkin == 7.0) {
  { k *= mix(0.62, 1.08, cav01);
    // Stitches across the seams the relief cut.
    float seam = smoothstep(-0.45, -0.75, cav);
    float dash = step(0.5, fract((p.x + p.y + p.z) * 34.0));
    k *= mix(1.0, 1.55, seam * dash); }
}
  // Wear: grime pooling low and in blotches, chipped (lighter) edges, hairline cracks.
  float wear = uWear;
  if (wear > 0.0) {
    float grime = smoothstep(0.32, 0.0, p.y) * 0.6 + smoothstep(0.58, 0.8, fxNoise(p * 6.0)) * 0.55;
    k *= 1.0 - wear * 0.38 * grime;
    float bend = clamp(length(fwidth(vFxNormal)) * 14.0, 0.0, 1.0);
    k *= 1.0 + wear * 0.3 * bend * step(0.45, fxNoise(p * 20.0));
    float crack = 1.0 - smoothstep(0.0, 0.025, abs(fxNoise(p * 11.0) - 0.5));
    k *= 1.0 - wear * 0.5 * crack * step(0.55, fxNoise(p * 3.0 + 7.0));
  }
  diffuseColor.rgb *= k;
}
#endif`;

/** Films and extras: run on the lit colour, before it is written. */
const FILM = /* glsl */ `
uniform vec2 uTurn; uniform float uWake; uniform vec2 uTier; uniform float uFilmA; uniform float uFilmB; uniform float uMix;
uniform vec3 uBow[5];
const vec2 FX_DIR = vec2(0.906, -0.423);
vec3 fxBow(float t) {
  t = fract(t);
  vec3 c = mix(uBow[0], uBow[1], smoothstep(0.0, 0.25, t));
  c = mix(c, uBow[2], smoothstep(0.25, 0.5, t));
  c = mix(c, uBow[3], smoothstep(0.5, 0.75, t));
  return mix(c, uBow[4], smoothstep(0.75, 1.0, t));
}
vec3 fxTintAt(float t, vec3 base) { return mix(base, fxBow(t), uTier.y); }
float fxSweep(float x) { return pow(1.0 - smoothstep(0.0, 0.14, abs(fract(x) - 0.5)), 1.4); }

void fxFilm(float style, vec3 n, vec3 view, float fres, float lit, float turn, out vec3 sheen, out vec3 shade, out float glass) {
  vec2 face = n.xy; vec3 p = vFxPos;
  vec3 base = mix(vec3(1.0), uFxTint, 0.3);
  sheen = vec3(0.0); shade = vec3(1.0); glass = 1.0;
  if (style < 0.5) {            // bubble: soap-film rim that circles the silhouette
    float rim = pow(fres, 2.5) * 0.9 + pow(fres, 8.0) * 0.8;
    rim *= 0.15 + 0.85 * (0.5 + 0.5 * cos(atan(face.y, face.x) - turn * 4.0));
    sheen = mix(base, fxBow(fres * 1.7 - turn), max(uTier.y, 0.7)) * rim * 3.2;
    shade = vec3(1.0 - 0.25 * pow(fres, 1.5));
  } else if (style < 1.5) {     // patina: verdigris blooms, polished ridges catch light
    float blot = smoothstep(0.45, 0.72, fxNoise(p * 7.0) * 0.7 + fxNoise(p * 17.0) * 0.3);
    vec3 green = mix(vec3(0.32, 0.62, 0.5), fxBow(0.45 + turn * 0.3), uTier.y);
    float bend = clamp(length(fwidth(n)) * 22.0, 0.0, 1.0);
    float glance = 0.3 + 0.7 * (0.5 + 0.5 * cos(atan(face.y, face.x) - turn * 3.0));
    sheen = green * blot * 0.9 + vec3(1.0, 0.86, 0.6) * bend * clamp(lit * 1.7, 0.0, 1.0) * glance * 2.4;
    shade = mix(vec3(1.0), vec3(0.4, 0.62, 0.55), blot);
  } else if (style < 2.5) {     // veins: glowing vessels that show most in shadow
    float v = fxNoise(p * 6.0 + vec3(turn * 0.7, uTime * 0.05, 0.0));
    float dark = 1.0 - clamp(lit * 1.5, 0.0, 1.0);
    float vein = pow(1.0 - abs(v * 2.0 - 1.0), 7.0);
    sheen = fxTintAt(v * 1.7 + turn * 0.5, mix(vec3(0.55, 1.0, 0.7), uFxTint, 0.4)) * vein * (0.6 + dark) * 3.6;
    shade = vec3(1.0 - 0.4 * (1.0 - vein));
  } else if (style < 3.5) {     // flip: two-tone lacquer whose split slides as it turns
    float side = dot(face, vec2(0.423, 0.906)) / max(0.25, length(face));
    float t = smoothstep(-0.1, 0.1, side - turn * 0.4);
    vec3 a = mix(uFxTint, fxBow(0.06 + turn), uTier.y), b = mix(vec3(1.0) - uFxTint * 0.6, fxBow(0.55 + turn), uTier.y);
    sheen = mix(a, b, t) * (0.22 + 0.2 * t);
    shade = mix(a * 0.7 + 0.15, vec3(1.12), t);
  } else if (style < 4.5) {     // ribbon: a rainbow band sweeping diagonally, plus a glare spot
    float s = dot(face, FX_DIR) * 0.45 + turn * 1.7;
    float band = 1.0 - smoothstep(0.12, 0.32, abs(fract(s) - 0.5)); band *= band;
    float glare = 1.0 - smoothstep(0.05, 0.8, distance(face, uTurn * 0.55));
    sheen = mix(base, fxBow((fract(s) - 0.16) / 0.68), max(uTier.y, 0.6)) * band * 0.85 + vec3(0.26) * glare;
    shade = vec3(1.0 - 0.3 * band);
  } else if (style < 5.5) {     // crackle: hot-coal seams between cooled plates
    vec2 crack = fxCracks(p * 4.6);
    float seam = 1.0 - smoothstep(0.0, 0.064, crack.x);
    float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * cos(6.2831 * (crack.y + turn * 0.55) + uTime * 1.3), 3.0);
    sheen = fxTintAt(crack.y * 2.3 + turn * 0.8, vec3(1.0, 0.45, 0.14)) * seam * pulse * 3.4;
    shade = vec3(1.0 - 0.45 * (1.0 - seam));
  } else if (style < 6.5) {     // oil: thin-film rainbow rippling with the viewing angle
    float t = fract(fres * 1.6 + turn * 0.8 + fxNoise(p * 3.0) * 0.4);
    float ripple = pow(0.5 + 0.5 * cos(t * 6.2831), 2.2);
    sheen = fxTintAt(t, vec3(0.72)) * (0.1 + 1.45 * ripple) * (0.35 + 0.9 * fres) * 1.2;
    shade = vec3(0.62 + 0.38 * ripple);
  } else if (style < 7.5) {     // chrome: banded sky-and-ground reflection with a hot spot
    float sky = p.y * 2.4 + fres * 0.35 + n.y * 0.6 + turn * 1.6;
    float band = abs(fract(sky) - 0.5) * 2.0;
    float bright = smoothstep(0.26, 0.18, band), dim = smoothstep(0.36, 0.44, band);
    float hot = pow(clamp(dot(n, normalize(vec3(0.35, 0.72, 0.6))), 0.0, 1.0), 30.0);
    sheen = fxTintAt(sky * 0.11 + turn * 0.25, vec3(1.0)) * bright * 2.3 + hot * 1.4;
    shade = vec3(1.0 - 0.55 * dim);
  } else if (style < 8.5) {     // gem: cut facets, each flashing at its own angle
    vec3 look = normalize(view);
    vec3 gn = normalize(cross(dFdx(view), dFdy(view)));
    gn *= dot(gn, look) < 0.0 ? -1.0 : 1.0;
    float sq = clamp(dot(gn, look), 0.0, 1.0);
    float k = fract(dot(gn, vec3(0.41, 0.73, 0.29)) * 2.2 + turn * 1.8);
    sheen = fxTintAt(dot(gn, vec3(0.29, 0.57, 0.19)) * 0.55 + turn * 0.4, base) * pow(max(0.0, 1.0 - abs(k * 2.0 - 1.0)), 5.0) * 2.2;
    shade = vec3(0.58 + 0.42 * floor(sq * 4.0 + 0.5) * 0.25);
  } else if (style < 9.5) {     // prism: a white streak split into RGB, with thin nicks
    float s = dot(face, vec2(-FX_DIR.y, FX_DIR.x)) * 0.5 + turn * 2.1;
    float split = 0.012 + uTier.y * 0.03;
    sheen = vec3(fxSweep(s + split), fxSweep(s), fxSweep(s - split)) * 1.15
          + vec3(0.5) * (1.0 - smoothstep(0.0, 0.055, abs(fract(-s * 1.7 + 0.31) - 0.5)));
  } else if (style < 10.5) {    // glass: see-through body, cloudy inside, bright at the edge
    float cloud = 0.72 + 0.56 * fxNoise(p * 2.6 + vec3(turn * 0.4));
    glass = clamp(mix(0.32 * cloud, 1.0, pow(fres, 1.1)), 0.0, 1.0);
    sheen = fxTintAt(0.55 + turn * 0.35, vec3(0.72, 0.86, 1.0)) * pow(fres, 2.2) * 2.4;
  } else {                      // dust: magic glitter, every grain flashing at its own angle
    vec3 cell = floor(p * 54.0);
    float h = fxHash(cell);
    float on = step(0.66, fract(h * 91.7));
    float k = fract(h * 6.3 + turn * 2.4 + dot(face, FX_DIR) * 0.55 + uTime * 0.12);
    sheen = fxTintAt(h * 3.1, vec3(1.0, 0.95, 0.8)) * on * pow(max(0.0, 1.0 - abs(k * 2.0 - 1.0)), 9.0) * 3.2;
  }
}`;

const FILM_APPLY = /* glsl */ `
{
  vec3 fxN = normalize(vFxNormal);
  float fxFres = 1.0 - clamp(abs(dot(fxN, normalize(-vFxView))), 0.0, 1.0);
if (uSkin == 5.0) {
  // Gloss follows the sculpted blobs and drips (no random sparkle pixels: they read as noise at pixel scale).
  outgoingLight += step(0.55, pow(max(dot(reflect(normalize(vFxView), fxN), normalize(vec3(-0.3, 0.8, 0.5))), 0.0), 14.0)) * 0.55
                 + pow(fxFres, 3.0) * 0.25;
}
if (uShadow > 0.0) {
  outgoingLight = outgoingLight * 0.1 + uFxTint * pow(fxFres, 2.2) * 1.5;
}
if (uFxGlitch > 0.0) {
  float sl = fxHash(vec3(floor(vFxPos.y * 16.0), floor(uTime * 14.0), 1.0));
  if (uFxGlitch > 0.0 && sl > 0.62) outgoingLight = sl > 0.82 ? vec3(outgoingLight.r * 1.8 + 0.2, 0.05, 0.15) : vec3(0.05, outgoingLight.g * 1.5 + 0.15, outgoingLight.b * 1.8 + 0.2);
}
if (uTier.x > 0.0) {
  float lit = clamp(dot(outgoingLight, vec3(0.3, 0.59, 0.11)) * 2.2, 0.0, 1.0);
  float turn = dot(uTurn, FX_DIR);
  float gain = uTier.x * uWake * (0.55 + 0.45 * lit);
  vec3 sheen, shade; float glass;
  fxFilm(uFilmA, fxN, vFxView, fxFres, lit, turn, sheen, shade, glass);
  if (uMix > 0.0) {
    vec3 sheenB, shadeB; float glassB;
    fxFilm(uFilmB, fxN, vFxView, fxFres, lit, turn, sheenB, shadeB, glassB);
    sheen = mix(sheen, sheenB, uMix); shade = mix(shade, shadeB, uMix); glass = mix(glass, glassB, uMix);
  }
  if (glass < 1.0) diffuseColor.a *= mix(1.0, glass, uTier.x);
  outgoingLight = outgoingLight * mix(vec3(1.0), max(shade, vec3(0.35)), gain) + gain * sheen;
}
}
#include <opaque_fragment>`;

const BOW = ['#ff5a3c', '#ffd75a', '#5cf08e', '#58a6ff', '#c262ff'];
const BOW_FORBIDDEN = ['#ff2a2a', '#ff8a3c', '#7a1fff', '#ff3ad1', '#3a0a5a'];

export interface LookOptions { skin?: SkinKind; wear?: number; mix?: number }

/**
 * Dress the monster: clone its toon materials with paint + films. Eyes (fxSkip) keep their own materials.
 * Call dispose() before applying a new look.
 */
export function applyEffects(rig: Rig, g: Genome, kinds: EffectKind[], opts: LookOptions = {}): FxHandle {
  const films = kinds.filter(isFilm).slice(0, 2);
  const extras = kinds.filter((k): k is ExtraKind => !isFilm(k));
  const skin = opts.skin ?? g.skin;
  const wear = opts.wear ?? g.wear;
  // Previewing a film on a lower tier still shows it at its home strength.
  const tier = TIER_FX[g.rarity];
  const home = films.reduce((m, f) => Math.max(m, TIER_FX[FILM_HOME[f]].amp), 0);
  const homeChroma = films.reduce((m, f) => Math.max(m, TIER_FX[FILM_HOME[f]].chroma), 0);
  const amp = films.length ? Math.max(tier.amp, home, g.shiny ? 0.55 : 0) : 0;
  const chroma = films.length ? Math.max(tier.chroma, homeChroma, g.shiny ? 0.6 : 0) : 0;
  const bow = (g.rarity === 'FORBIDDEN' ? BOW_FORBIDDEN : BOW).map((h) => new THREE.Color(h));

  const uniforms = {
    uWear: { value: wear }, uShadow: { value: extras.includes('shadow') ? 1 : 0 }, uTime: { value: 0 }, uFxTint: { value: new THREE.Color(g.fxTint) }, uFxGlitch: { value: 0 },
    uFxRoot: { value: new THREE.Matrix4() }, uFxScale: { value: Math.max(0.4, rig.height) },
    uTurn: { value: new THREE.Vector2() }, uWake: { value: 1 }, uTier: { value: new THREE.Vector2(amp, chroma) },
    uFilmA: { value: films.length ? FILMS.indexOf(films[0]) : 0 },
    uFilmB: { value: films.length > 1 ? FILMS.indexOf(films[1]) : 0 },
    uMix: { value: films.length > 1 ? (opts.mix ?? g.fxMix) || 0.4 : 0 },
    uBow: { value: bow },
  };

  const skinHex = new Set([g.palette.skin, g.palette.skinShade, g.palette.belly].map((h) => new THREE.Color(h).getHexString()));
  const meshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || o.userData.fxShell || o === rig.shadow) return;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.fxSkip) return;
    meshes.push(m);
  });

  const glassy = films.includes('glass');
  const clones = new Map<THREE.Material, THREE.Material>();
  for (const m of meshes) {
    const base = (m.userData.baseMat ??= m.material) as THREE.Material;
    if (!(base instanceof THREE.MeshToonMaterial)) continue;
    let clone = clones.get(base);
    if (!clone) {
      const isSkin = skinHex.has(base.color.getHexString());
      const defines: Record<string, string> = { FX_PAINT: '1' };
      // One program for clothes and skin, including double-sided pieces.
      // Unsculpted meshes read the neutral generic vertex attribute (zero).
      defines.FX_CAVITY = '1';
      const own = { uSkin: { value: isSkin ? SKINS.indexOf(skin) : 0 } };
      const c = base.clone();
      c.defines = { ...(c.defines ?? {}), ...defines };
      if (glassy) c.transparent = true;
      c.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, own);
        shader.vertexShader = COMMON + '\n' + CAVITY_VERT + '\n' + shader.vertexShader
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            transformed.x += (fxHash(vec3(floor(transformed.y * 14.0), floor(uTime * 14.0), 0.0)) - 0.5) * 0.18 * uFxGlitch;`)
          .replace('#include <project_vertex>', VERT);
        shader.fragmentShader = COMMON + '\n' + CAVITY_FRAG + '\n' + FILM + '\n' + shader.fragmentShader
          .replace('#include <color_fragment>', PAINT)
          .replace('#include <opaque_fragment>', FILM_APPLY);
      };
      const key = Object.entries(defines).map(([k, v]) => `${k}=${v}`).sort().join('|');
      c.customProgramCacheKey = () => `v5fx:${key}`;
      clone = c;
      clones.set(base, clone);
    }
    m.material = clone;
  }

  const shells: THREE.Mesh[] = [];
  let glowMat: THREE.MeshBasicMaterial | null = null;
  const glowU = { uGlow: { value: 0.045 } };
  if (extras.includes('glow')) {
    // A back-facing shell pushed out along the normal in view space reads as a pixel halo.
    glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(g.fxTint), side: THREE.BackSide, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
    glowMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, glowU);
      shader.vertexShader = 'uniform float uGlow;\n' + shader.vertexShader.replace('#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        mvPosition.xyz += normalize(normalMatrix * normal) * uGlow;
        gl_Position = projectionMatrix * mvPosition;`);
    };
    for (const m of meshes) {
      if (!((m.userData.baseMat ?? m.material) instanceof THREE.MeshToonMaterial)) continue;
      const shell = new THREE.Mesh(m.geometry, glowMat);
      shell.userData.fxShell = true;
      shell.renderOrder = 5;
      m.add(shell);
      shells.push(shell);
    }
  }

  const fwd = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const lastTurn = new THREE.Vector2();
  let speed = 0;
  let glitchUntil = -1, nextGlitch = 1;
  return {
    kinds,
    update: (dt, t, ctx) => {
      uniforms.uTime.value = t;
      rig.root.updateMatrixWorld();
      uniforms.uFxRoot.value.copy(rig.root.matrixWorld).invert();
      if (ctx) {
        // Turn = where the head faces, in camera space, nudged by the pointer and a slow idle drift.
        rig.neck.getWorldQuaternion(qa);
        ctx.camera.getWorldQuaternion(qb);
        fwd.set(0, 0, 1).applyQuaternion(qa).applyQuaternion(qb.invert());
        const turn = uniforms.uTurn.value;
        turn.set(fwd.x + Math.sin(t * 0.37) * 0.06, fwd.y + Math.cos(t * 0.29) * 0.04);
        if (ctx.pointer) turn.addScaledVector(ctx.pointer, 0.22);
        if (dt > 0) speed = speed * 0.9 + (turn.distanceTo(lastTurn) / dt) * 0.1;
        lastTurn.copy(turn);
        uniforms.uWake.value = Math.min(1, 0.45 + 0.55 * Math.min(1, turn.length() * 2.2) + speed * 0.35);
      }
      if (extras.includes('glitch')) {
        if (t > nextGlitch) { glitchUntil = t + 0.12 + Math.random() * 0.2; nextGlitch = t + 0.8 + Math.random() * 2.2; }
        uniforms.uFxGlitch.value = t < glitchUntil ? 1 : 0;
      }
      if (glowMat) { const pulse = 0.5 + 0.5 * Math.sin(t * 2.2); glowMat.opacity = 0.4 + pulse * 0.35; glowU.uGlow.value = 0.04 + pulse * 0.015; }
    },
    dispose: (keep) => {
      for (const m of meshes) if (m.userData.baseMat) m.material = m.userData.baseMat as THREE.Material;
      for (const c of clones.values()) if (!keep?.(c)) c.dispose();
      for (const s of shells) s.removeFromParent();
      if (glowMat && !keep?.(glowMat)) glowMat.dispose();
    },
  };
}

/** Tiers unlock film pools; higher tiers may blend a second film, and some add an extra. */
export function rollEffects(rarity: Rarity, roll: () => number, shiny: boolean): { effects: EffectKind[]; mix: number } {
  const pick = <T,>(xs: T[]) => xs[Math.floor(roll() * xs.length) % xs.length];
  const order: Rarity[] = ['UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];
  const out: EffectKind[] = [];
  let mix = 0;
  const pool = TIER_FX[rarity].films;
  if (pool.length) out.push(pick(pool));
  const lower = order.slice(0, Math.max(0, order.indexOf(rarity))).flatMap((t) => TIER_FX[t].films);
  if (rarity === 'FORBIDDEN') {
    out.push(pick(['crackle', 'veins', 'glass', 'oil'] as FilmKind[]));
    mix = 0.35 + roll() * 0.2;
    out.push(pick(['shadow', 'glitch'] as ExtraKind[]));
  } else if (lower.length && order.indexOf(rarity) >= 2 && roll() < 0.4) {
    const second = pick(lower);
    if (second !== out[0]) { out.push(second); mix = 0.25 + roll() * 0.25; }
  }
  if (shiny && !out.includes('dust')) {
    if (out.filter(isFilm).length < 2) { out.push('dust'); if (out.filter(isFilm).length === 2) mix = 0.5; }
  }
  const glowChance: Partial<Record<Rarity, number>> = { RARE: 0.3, LEGENDARY: 0.4, MYTHIC: 0.5 };
  if (roll() < (glowChance[rarity] ?? 0)) out.push('glow');
  return { effects: out, mix };
}
