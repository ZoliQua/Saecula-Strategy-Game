/*
 * Which scene objects keep a texture alive (M42). Texture release
 * (RenderSystem.releaseAbsentCivs and friends) keeps every key a scene object
 * shows; a corpse image must not pin a defeated civ's unit sheet, so it is
 * marked here and skipped. When the sheet goes, the texture manager's REMOVE
 * event destroys the corpse (RemainsLayer.dropTexture). No engine import: a
 * module WeakSet and a structural walk.
 */

const noHold = new WeakSet<object>();

/** Marks `o` as not holding its texture (nor, for a Container, its children's). */
export function markNoTextureHold(o: object): void {
  noHold.add(o);
}

/** Whether `o` keeps its texture in use (false once marked). */
export function holdsTexture(o: object): boolean {
  return !noHold.has(o);
}

/**
 * Texture keys of `objects` and, recursively, of a Container's `list`,
 * skipping marked objects (a marked Container with its whole list).
 */
export function textureKeysShown(objects: readonly unknown[]): Set<string> {
  const keys = new Set<string>();
  const visit = (list: readonly unknown[]): void => {
    for (const o of list) {
      if (typeof o !== 'object' || o === null || noHold.has(o)) continue;
      const key = (o as { texture?: { key?: unknown } }).texture?.key;
      if (typeof key === 'string' && key) keys.add(key);
      const children = (o as { list?: unknown }).list;
      if (Array.isArray(children)) visit(children);
    }
  };
  visit(objects);
  return keys;
}
