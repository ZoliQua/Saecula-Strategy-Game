import type Phaser from 'phaser';

/** The part of a Phaser scene a pool needs: making graphics objects. */
export interface GraphicsMaker {
  add: { graphics(): Phaser.GameObjects.Graphics };
}

/**
 * Reusable graphics objects for map marks (M28): each mark gets its own,
 * at its own tile's depth, so a far mark never draws over a nearer building
 * (M26–M27 drew every mark on one object at one shared depth).
 */
export class MarkPool {
  private readonly items: Phaser.GameObjects.Graphics[] = [];
  private used = 0;

  constructor(private readonly scene: GraphicsMaker) {}

  /** Starts a frame: every mark drawn before `end()` replaces the last frame's. */
  begin(): void {
    this.used = 0;
  }

  /** A cleared, visible graphics object at this depth for one mark. */
  next(depth: number): Phaser.GameObjects.Graphics {
    let g = this.items[this.used];
    if (!g) {
      g = this.scene.add.graphics();
      this.items.push(g);
    }
    this.used++;
    g.clear();
    g.setDepth(depth);
    g.setVisible(true);
    return g;
  }

  /** Hides the objects this frame did not use. */
  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i]!.setVisible(false);
  }

  /** How many marks the last frame drew (tests). */
  get size(): number {
    return this.used;
  }
}
