import { SEASON_LOOK } from '../../../config/visual';

/** 0xRRGGBB → a GLSL vec3 literal. */
export function glslColor(hex: number): string {
  const c = (s: number) => (((hex >> s) & 0xff) / 255).toFixed(4);
  return `vec3(${c(16)}, ${c(8)}, ${c(0)})`;
}

const L = SEASON_LOOK;
/** About the tree atlas size in px (trees.ts: 8 × 124 by 2 × 176): fine noise in texels of the sprite. */
const SEASON_TEX_SIZE = [992, 352] as const;

/**
 * GLSL of the season colour grade (M37), spliced into the lit fragment
 * shader after the albedo sample and before lighting. Works on the
 * un-premultiplied albedo `c`, the view-space normal `n` and the world
 * position `world` (px). `foliage` compiles the tree variant (autumn
 * patches, bare crowns, blossom, snow on tier tops) instead of the ground
 * one (dry grass, snow cover with a noisy edge).
 *
 * uSeason = (greenToAutumn, greenBoost, snow, bare), see seasonGrade.ts.
 */
export function seasonGlsl(foliage: boolean): string {
  return `
uniform vec4 uSeason;
uniform vec2 uScroll;
/** Texture-space scale for the fine noise (about the tree atlas in px). */
const vec2 kSeasonTexSize = vec2(${SEASON_TEX_SIZE[0].toFixed(1)}, ${SEASON_TEX_SIZE[1].toFixed(1)});

float sHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float sNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float sFbm(vec2 p) {
    return sNoise(p) * 0.55 + sNoise(p * 2.07 + 13.1) * 0.3 + sNoise(p * 4.31 + 7.7) * 0.15;
}

vec3 autumnTone(float k) {
    float t = clamp(k, 0.0, 1.0) * 3.0;
    vec3 a = mix(${glslColor(L.autumn[0])}, ${glslColor(L.autumn[1])}, clamp(t, 0.0, 1.0));
    a = mix(a, ${glslColor(L.autumn[2])}, clamp(t - 1.0, 0.0, 1.0));
    return mix(a, ${glslColor(L.autumn[3])}, clamp(t - 2.0, 0.0, 1.0));
}

vec4 seasonal(vec3 c0, vec3 n, vec2 world, vec2 tex) {
    vec3 c = c0;
    float keep = 1.0;
    float lum = dot(c0, vec3(0.299, 0.587, 0.114));
    // Greenness of the painted albedo: grass, leaves and needles; bark, rock, sand and water stay out.
    float w = clamp((c0.g - max(c0.r, c0.b)) * 4.0, 0.0, 1.0);
    // The painted light and shade relative to a mid green, carried onto every replacement colour.
    float shade = clamp(lum / 0.36, 0.25, 1.8);
    float patchN = sFbm(world / ${L.autumnPatchPx.toFixed(1)});
${foliage ? FOLIAGE_BODY : GROUND_BODY}
    return vec4(c, keep);
}
`;
}

/** Trees and bushes: conifers (blue-dark needles) keep green under snow, broadleaf turn and drop. */
const FOLIAGE_BODY = `
    // Leaves and needles: any green-dominant texel, also the yellow-green birch crowns.
    w = smoothstep(0.0, 0.07, c0.g - max(c0.r, c0.b));
    float conifer = smoothstep(0.46, 0.53, c0.b / max(c0.g, 0.001));
    float broad = 1.0 - conifer;
    // Fine detail rides on the sprite (tex), so it does not crawl while trees sway; the colour of a whole crown comes from world space.
    float fine = sNoise(tex / 2.2) * 0.6 + sNoise(tex / 6.0) * 0.4;
    if (uSeason.y > 0.0) {
        vec3 fresh = mix(vec3(lum), c0, 1.45) * vec3(1.04, 1.12, 0.84);
        c = mix(c, fresh, w * uSeason.y * (0.55 + 0.45 * broad));
        // Blossom: pale clusters on some broadleaf crowns, where the crown faces the sky.
        float bloomTree = smoothstep(0.5, 0.6, patchN);
        float speck = smoothstep(0.7, 0.8, sNoise(tex / 1.6)) * smoothstep(0.35, 0.6, sNoise(tex / 7.0));
        float bloom = speck * bloomTree * broad * w * smoothstep(-0.1, 0.4, n.y);
        c = mix(c, ${glslColor(L.blossom)} * clamp(shade * 1.2, 0.75, 1.3), bloom * uSeason.y);
    }
    if (uSeason.x > 0.0) {
        // Crown-sized patches pick gold, orange, rust or brown; a finer noise breaks each crown up.
        float k = (patchN - 0.3) * 2.1 + (fine - 0.5) * 0.5;
        vec3 tone = autumnTone(k) * clamp(shade * 1.05, 0.3, 1.7);
        // Some trees still hold a little green, conifers stay green.
        float turned = smoothstep(0.18, 0.4, sNoise(world / 23.0 + 3.7) + 0.25);
        c = mix(c, tone, w * uSeason.x * broad * turned);
        c = mix(c, c * vec3(0.92, 0.95, 0.9), w * uSeason.x * conifer);
    }
    if (uSeason.w > 0.0) {
        float bare = clamp(uSeason.w * 1.35, 0.0, 1.0);
        // Bare crowns: grey-brown twigs with the painted shading, and the crown opens up between the branches.
        float twigs = smoothstep(0.3, 0.62, fine);
        vec3 twig = ${glslColor(L.bark)} * clamp(shade * 0.85, 0.3, 1.15) * (0.75 + 0.35 * twigs);
        c = mix(c, twig, w * broad * bare);
        // Gaps between the branches: the ground shows through a bare crown.
        float gaps = smoothstep(0.36, 0.5, sNoise(tex / 1.7) * 0.55 + sNoise(tex / 4.5) * 0.45);
        keep = mix(1.0, gaps, w * broad * bare * 0.9);
        // Winter needles: darker, colder.
        c = mix(c, c0 * vec3(0.78, 0.86, 0.9), w * conifer * uSeason.w * 0.8);
    }
    if (uSeason.z > 0.0) {
        float up = smoothstep(0.05, 0.5, n.y);
        float clump = sNoise(tex / ${L.snowClumpPx.toFixed(1)}) * 0.55 + sNoise(tex / 13.0) * 0.45;
        float lie = smoothstep(0.55, 0.85, up * 0.75 + clump * 0.55) * mix(0.8, 1.0, conifer);
        float cover = lie * clamp(uSeason.z * 1.4 - 0.2, 0.0, 1.0);
        vec3 snow = mix(${glslColor(L.snowShade)}, ${glslColor(L.snow)}, clamp(up * 1.2, 0.0, 1.0)) * clamp(0.82 + lum * 0.6, 0.8, 1.05);
        c = mix(c, snow, cover);
        // Snow on a bare branch is solid.
        keep = max(keep, cover);
    }
`;

/** Baked ground: grass greens dry out in autumn, and snow covers all but water and rock faces. */
const GROUND_BODY = `
    if (uSeason.y > 0.0) {
        vec3 fresh = mix(vec3(lum), c0, 1.3) * vec3(1.0, 1.08, 0.86);
        c = mix(c, fresh, w * uSeason.y);
    }
    if (uSeason.x > 0.0) {
        vec3 dry = mix(${glslColor(L.dryGrass[0])}, ${glslColor(L.dryGrass[1])}, patchN) * shade;
        // Fallen leaves: small rust and gold flecks on the grass.
        float leaf = step(0.93, sHash(floor(world / 1.5))) * smoothstep(0.45, 0.6, sNoise(world / 40.0));
        dry = mix(dry, autumnTone(sHash(floor(world / 1.5) + 7.0)) * shade, leaf);
        c = mix(c, dry, w * uSeason.x * 0.75);
    }
    if (uSeason.w > 0.0) {
        vec3 dull = mix(vec3(lum), c, 0.55) * vec3(1.06, 1.0, 0.9);
        c = mix(c, dull, w * uSeason.w * 0.6);
    }
    if (uSeason.z > 0.0) {
        float water = smoothstep(0.03, 0.1, c0.b - c0.g);
        // Flat ground faces up (n.y 0.87); cliff faces look at the viewer and keep their rock.
        float up = smoothstep(0.35, 0.65, n.y);
        float e = sFbm(world / ${L.snowEdgePx.toFixed(1)});
        // Snow first lies in patches and spreads as uSeason.z grows; the edge is noisy at every scale.
        float reach = uSeason.z * 0.8 + 0.12 + (sNoise(world / 9.0) - 0.5) * 0.08;
        float cover = smoothstep(e - 0.05, e + 0.05, reach) * up * (1.0 - water);
        // Snow keeps a hint of the ground's relief, and its thin edge is cool and grey-blue.
        float edge = 1.0 - smoothstep(0.0, 0.08, reach - e);
        // Wind-blown drifts: soft cool hollows and brighter crests, plus the ground's own painted relief.
        float drift = sFbm(world / 34.0 + vec2(5.3, 1.7));
        vec3 snow = mix(${glslColor(L.snow)}, ${glslColor(L.snowShade)}, clamp(edge * 0.75 + (0.55 - drift) * 0.7 + (1.0 - shade) * 0.3, 0.0, 1.0));
        snow *= clamp(0.93 + (lum - 0.32) * 0.6 + (drift - 0.5) * 0.12, 0.8, 1.04);
        c = mix(c, snow, cover);
    }
`;

/** The call that applies the grade (premultiplied alpha in, premultiplied out). */
export const SEASON_APPLY = `
    if (uSeason != vec4(0.0) && color.a > 0.0) {
        vec2 world = uScroll + vec2(gl_FragCoord.x, -gl_FragCoord.y) / uCamera.w;
        vec4 graded = seasonal(color.rgb / color.a, n, world, outTexCoord * kSeasonTexSize);
        color = vec4(graded.rgb, 1.0) * (color.a * graded.a);
    }
`;
