import { describe, expect, it } from 'vitest';
import { WIND } from '../../../config/visual';
import { swayDx, type WindDir } from '../../../game/wind';
import { buildIsoLightVert, decode, glslFloat } from './isoLightVert';

describe('sway vertex shader (M40)', () => {
  const vert = buildIsoLightVert();

  it('keeps Phaser Multi.vert attributes and varyings', () => {
    for (const a of ['vec2 inPosition', 'vec2 inTexCoord', 'float inTexId', 'float inTintEffect', 'vec4 inTint']) {
      expect(vert).toContain(`attribute ${a};`);
    }
    for (const v of ['vec2 outTexCoord', 'float outTexId', 'float outTintEffect', 'vec4 outTint']) {
      expect(vert).toContain(`varying ${v};`);
    }
    expect(vert).toContain('uniform mat4 uProjectionMatrix;');
    expect(vert).toContain('uniform vec2 uResolution;');
    expect(vert).toContain('gl_Position = uProjectionMatrix * vec4(pos, 1.0, 1.0);');
  });

  it('declares high precision and the wind uniforms', () => {
    expect(vert).toContain('precision highp float;');
    expect(vert).toContain('uniform vec4 uWind;');
    expect(vert).toContain('uniform vec4 uWindView;');
  });

  it('bakes the WIND numbers as literals', () => {
    for (const n of [WIND.tag, WIND.sway.rates[0], WIND.sway.rates[1], WIND.gust.rate, WIND.gust.wavelengthPx]) {
      expect(vert).toContain(glslFloat(n));
    }
  });

  it('restores the tint effect and texture unit of tagged vertices, branch-free', () => {
    expect(vert).toContain('outTintEffect = inTintEffect * (1.0 - sw);');
    expect(vert).toContain('outTexId = inTexId * (1.0 - sw);');
    expect(vert).toContain(`float sw = step(${glslFloat(WIND.tag - 0.5)}, inTintEffect);`);
    expect(vert).not.toMatch(/\bif\s*\(/);
    expect(vert).not.toContain('pow(');
  });

  it('formats GLSL floats', () => {
    expect(glslFloat(1)).toBe('1.0');
    expect(glslFloat(0.3)).toBe('0.3');
    expect(glslFloat(8)).toBe('8.0');
    expect(glslFloat(-2)).toBe('-2.0');
    expect(() => glslFloat(Number.NaN)).toThrow();
  });

  it('decode documents the encoding: 0, 1, 2 untouched, tag + reach sways', () => {
    for (const e of [0, 1, 2]) expect(decode(e)).toEqual({ sway: false, effect: e });
    expect(decode(WIND.tag + 12.5)).toEqual({ sway: true, reach: 12.5 });
  });

  it('the emitted GLSL shift matches swayDx (JS transcription of the shader)', () => {
    // Evaluate the shader's own lines in JS, so a drift between the GLSL and wind.ts fails here.
    const body = vert.slice(vert.indexOf('void main ()'));
    const pick = (name: string) => {
      const m = new RegExp(`float ${name} = ([^;]+);`).exec(body);
      expect(m, name).not.toBeNull();
      return m![1]!;
    };
    const js = (e: string) =>
      e
        .replace(/dot\(world, uWind\.zw\)/g, '(wx * dx + wy * dy)')
        .replace(/\bsin\(/g, 'Math.sin(')
        .replace(/\bmax\(/g, 'Math.max(');
    const shift = new Function(
      'tint', 'phaseIn', 'px', 'py', 't', 'strength', 'dx', 'dy', 'ox', 'oy', 'invZoom',
      `const step = (e, x) => (x < e ? 0 : 1);
       const sw = ${js(pick('sw'))};
       const reach = ${js(pick('reach').replace('inTintEffect', 'tint'))};
       const phase = phaseIn * sw;
       const wx = ox + px * invZoom, wy = oy + py * invZoom;
       const front = ${js(pick('front'))};
       const g = ${js(pick('g'))};
       const osc = ${js(pick('osc'))};
       const lean = ${js(pick('lean'))};
       return reach * lean * dx;`.replace(/inTintEffect/g, 'tint'),
    ) as (...a: number[]) => number;
    const dirs: WindDir[] = [{ x: 1, y: 0 }, { x: Math.cos(0.7), y: Math.sin(0.7) }, { x: Math.cos(-0.5), y: Math.sin(-0.5) }];
    let checked = 0;
    for (const dir of dirs) {
      for (const [reach, phase, px, py, t, s, zoom] of [
        [30, 0.4, 100, 200, 1.5, 0.25, 1],
        [12.5, 2.1, 640, 360, 17.3, 1, 0.5],
        [55, 5.9, 3, 700, 60.1, 0.55, 2],
      ] as const) {
        const ox = 1234, oy = -321;
        const wx = ox + px / zoom, wy = oy + py / zoom;
        const want = swayDx(reach, phase, wx, wy, t, dir, s);
        const got = shift(WIND.tag + reach, phase, px, py, t, s, dir.x, dir.y, ox, oy, 1 / zoom);
        expect(got).toBeCloseTo(want, 9);
        // Untagged vertices never move (the shift may be -0, and x + -0 is x).
        for (const e of [0, 1, 2]) expect(px + shift(e, phase, px, py, t, s, dir.x, dir.y, ox, oy, 1 / zoom)).toBe(px);
        checked++;
      }
    }
    expect(checked).toBe(9);
  });
});
