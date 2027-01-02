import type Phaser from 'phaser';
import { REMAINS } from '../../../config/visualCarry';
import { RemainsBook } from '../../../game/remains';
import type { Corpse } from './carryView';

interface Lying {
  readonly c: Corpse;
  readonly body: Phaser.GameObjects.Image;
  readonly team: Phaser.GameObjects.Image;
}

/**
 * The fallen (M42): one darkened body image and one darkened team image per
 * corpse, lying where the unit fell, faded by the book (game time, so a
 * pause freezes them). Images are created and destroyed, never pooled: a
 * pooled hidden image would keep its old texture key. The factory marks them
 * as not holding their texture, so a civ's sheet can still be released; the
 * sheet's removal then destroys them here (`dropTexture`). No input: clicks
 * pass through to what lies under.
 */
export class RemainsLayer {
  private readonly book = new RemainsBook<Lying>();

  constructor(private readonly make: (key: string, frame: number) => Phaser.GameObjects.Image) {}

  /** Corpses lying now (solid and fading). */
  get size(): number {
    return this.book.size;
  }

  /** Corpses fading now. */
  get fading(): number {
    return this.book.size - this.book.solid;
  }

  spawn(c: Corpse, nowMs: number): void {
    const body = this.make(c.key, c.frame)
      .setTint(REMAINS.tint)
      .setFlipX(c.flip)
      .setOrigin(0.5, c.originY)
      .setPosition(c.x, c.y)
      .setDepth(c.depth);
    const team = this.make(c.maskKey, c.frame)
      .setTint(c.team)
      .setFlipX(c.flip)
      .setOrigin(0.5, c.originY)
      .setPosition(c.x, c.y)
      .setDepth(c.depth + 0.0001);
    for (const gone of this.book.add({ c, body, team }, nowMs)) destroy(gone);
  }

  /** Fades every corpse to its age, shows it where `shown`, destroys the faded ones. */
  update(nowMs: number, shown: (c: Corpse) => boolean): void {
    for (const gone of this.book.sweep(nowMs)) destroy(gone);
    this.book.forEach(nowMs, (l, alpha) => {
      const v = shown(l.c);
      l.body.setAlpha(alpha).setVisible(v);
      l.team.setAlpha(alpha).setVisible(v);
    });
  }

  /** Destroys every corpse showing texture `key` (its body or team mask); returns how many. */
  dropTexture(key: string): number {
    const gone = this.book.drop((l) => l.c.key === key || l.c.maskKey === key);
    for (const l of gone) destroy(l);
    return gone.length;
  }

  clear(): void {
    for (const l of this.book.clear()) destroy(l);
  }
}

function destroy(l: Lying): void {
  l.body.destroy();
  l.team.destroy();
}
