import { describe, expect, it } from 'vitest';
import { buildIsoLightFrag } from './isoLightFrag';
import { glslColor } from './seasonShader';

describe('season fragment shader (M37)', () => {
  it('the plain pipeline has no season code (summer stays today’s shader)', () => {
    const plain = buildIsoLightFrag(false);
    expect(plain).not.toMatch(/uSeason|uScroll|seasonal/);
    expect(plain).toContain('gl_FragColor = vec4(color.rgb * light, color.a);');
  });

  it('the season variants grade the albedo before lighting, and branch out at a zero grade', () => {
    for (const foliage of [false, true]) {
      const frag = buildIsoLightFrag(true, foliage);
      const apply = frag.indexOf('= seasonal(');
      expect(apply).toBeGreaterThan(frag.indexOf('vec3 n = normalize('));
      expect(apply).toBeLessThan(frag.indexOf('vec3 light ='));
      expect(frag).toContain('if (uSeason != vec4(0.0)');
    }
    expect(buildIsoLightFrag(true, true)).toContain('conifer');
    expect(buildIsoLightFrag(true, false)).not.toContain('conifer');
  });

  it('writes colours as GLSL literals', () => {
    expect(glslColor(0xff8000)).toBe('vec3(1.0000, 0.5020, 0.0000)');
  });
});
