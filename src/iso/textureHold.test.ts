import { describe, expect, it } from 'vitest';
import { holdsTexture, markNoTextureHold, textureKeysShown } from './textureHold';

const img = (key: string) => ({ texture: { key } });
const marked = <T extends object>(o: T): T => {
  markNoTextureHold(o);
  return o;
};

describe('textureKeysShown', () => {
  it('finds every key, inside Containers too', () => {
    const keys = textureKeysShown([img('a'), { list: [img('b'), { list: [img('c')] }] }, { texture: undefined }]);
    expect([...keys].sort()).toEqual(['a', 'b', 'c']);
  });

  it('skips marked objects, a marked one inside a list too', () => {
    const corpse = marked(img('sheet'));
    const inner = marked(img('mask'));
    const keys = textureKeysShown([corpse, { list: [inner, img('d')] }]);
    expect([...keys]).toEqual(['d']);
  });

  it('an unmarked object with the same key still counts', () => {
    const corpse = marked(img('sheet'));
    expect(textureKeysShown([corpse, img('sheet')]).has('sheet')).toBe(true);
  });

  it('a marked Container skips its whole list', () => {
    const box = marked({ list: [img('x')] });
    expect(textureKeysShown([box]).size).toBe(0);
  });

  it('holdsTexture reports the mark', () => {
    const o = img('k');
    expect(holdsTexture(o)).toBe(true);
    markNoTextureHold(o);
    expect(holdsTexture(o)).toBe(false);
  });
});
