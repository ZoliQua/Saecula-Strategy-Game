import { WIND } from '../../../config/visual';

/** A finite number as a GLSL float literal (`1` → `1.0`, `0.3` → `0.3`). */
export function glslFloat(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`glslFloat: not finite: ${n}`);
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

/** What a vertex's `inTintEffect` means to the sway shader (documents the encoding). */
export type Decoded = { sway: false; effect: number } | { sway: true; reach: number };

/**
 * JS transcription of the shader's decode: Phaser's tint effects (0, 1, 2)
 * pass through; `WIND.tag + reach` marks a bending vertex whose tip moves
 * `reach` screen px of lever (its `inTexId` then carries the sway phase).
 */
export function decode(tintEffect: number): Decoded {
  if (tintEffect < WIND.tag - 0.5) return { sway: false, effect: tintEffect };
  return { sway: true, reach: tintEffect - WIND.tag };
}

/** `x^n` for a whole `n ≥ 1` as repeated products (no `pow`: `pow(0, n)` may be undefined on some GPUs). */
function glslPow(x: string, n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error(`glslPow: exponent must be a whole number ≥ 1: ${n}`);
  return Array.from({ length: n }, () => x).join(' * ');
}

/**
 * Phaser's Multi.vert (same attributes, varyings and uniforms) plus the
 * M40 sway: tagged vertices shift horizontally by
 * `reach × swayLean(phase, t, strength, gust(world, t)) × dir.x`, the GLSL
 * mirror of `swayDx` in `game/wind.ts`. Untagged vertices (`inTintEffect`
 * 0..2) get `reach = 0`, so their position, tint effect and texture unit are
 * exactly Phaser's. Branch-free.
 *
 * Uniforms: `uWind` = (tSec, strength, dir.x, dir.y); `uWindView` = (world x
 * and y of the camera's top-left, 1 / zoom, zoom).
 */
export function buildIsoLightVert(): string {
  const f = glslFloat;
  const { sway, gust } = WIND;
  return `
#define SHADER_NAME ISO_LIGHT_VS

precision highp float;

uniform mat4 uProjectionMatrix;
uniform vec2 uResolution;
uniform vec4 uWind;
uniform vec4 uWindView;

attribute vec2 inPosition;
attribute vec2 inTexCoord;
attribute float inTexId;
attribute float inTintEffect;
attribute vec4 inTint;

varying vec2 outTexCoord;
varying float outTexId;
varying float outTintEffect;
varying vec4 outTint;

void main ()
{
    float sw = step(${f(WIND.tag - 0.5)}, inTintEffect);
    float reach = (inTintEffect - ${f(WIND.tag)}) * sw;
    float phase = inTexId * sw;
    float t = uWind.x;
    float strength = uWind.y;

    vec2 world = uWindView.xy + inPosition * uWindView.z;
    float front = max(0.0, sin(${f(2 * Math.PI)} / ${f(gust.wavelengthPx)} * dot(world, uWind.zw) - ${f(gust.rate)} * t));
    float g = 1.0 + ${f(gust.amp)} * strength * ${glslPow('front', gust.sharp)};
    float osc = ${f(sway.mix[0])} * sin(${f(sway.rates[0])} * t + phase) + ${f(sway.mix[1])} * sin(${f(sway.rates[1])} * t + 2.0 * phase);
    float lean = strength * g * (${f(sway.lean)} * osc + ${f(sway.bias)});

    vec2 pos = inPosition;
    pos.x += reach * lean * uWind.z;

    gl_Position = uProjectionMatrix * vec4(pos, 1.0, 1.0);

    outTexCoord = inTexCoord;
    outTexId = inTexId * (1.0 - sw);
    outTint = inTint;
    outTintEffect = inTintEffect * (1.0 - sw);
}
`;
}
