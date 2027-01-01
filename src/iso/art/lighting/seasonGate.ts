/**
 * Which scenes have objects bound to the season pipelines (M37).
 *
 * Phaser runs every registered pipeline's onRender on each render, whether
 * or not anything draws with it, and a LightPipeline's onRender culls and
 * sorts the lights and uploads their uniforms. The season pipelines skip
 * that work while no scene object uses them (summer), so summer costs what
 * it did before M37. Phaser-free so it can be unit-tested.
 */
const active = new WeakSet<object>();

/** Marks `scene` as drawing (true) or not drawing (false) with the season pipelines. */
export function setSeasonPipelinesActive(scene: object, on: boolean): void {
  if (on) active.add(scene);
  else active.delete(scene);
}

/**
 * True when the season pipelines must prepare their uniforms for `scene`.
 * Checked at the start of every onRender, which Phaser runs before the
 * scene's objects draw, so the first frame after switching on already has
 * fresh lights.
 */
export function seasonPipelinesActive(scene: object): boolean {
  return active.has(scene);
}
