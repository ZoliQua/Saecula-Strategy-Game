import Phaser from 'phaser';
import { TERRAIN_LOOK } from '../config/visual';
import { isSwayPipeline } from '../iso/art/lighting/IsoLightPipeline';
import { swayLightsActive, writeSwayQuad, type SwayTarget } from '../iso/art/lighting/swayQuad';
import { bushNeedsPlainPath, bushQuad } from './forestSway';

type Matrix = Phaser.GameObjects.Components.TransformMatrix;
type ImageRender = {
  renderWebGL(
    this: Phaser.GameObjects.Image,
    renderer: Phaser.Renderer.WebGL.WebGLRenderer,
    src: Phaser.GameObjects.Image,
    camera: Phaser.Cameras.Scene2D.Camera,
    parentMatrix: Matrix,
  ): void;
};

/**
 * A berry bush that bends its top in the wind on the lit pipelines (M40).
 * Elsewhere (lighting off, Phaser's MultiPipeline, lights inactive, below
 * `swayMinZoom`, in a container, or with anything `bushQuad` does not model:
 * a crop, a trimmed frame, flipY, a rotation, a negative scale, pre / post FX)
 * it is a plain Image.
 */
export class SwayBush extends Phaser.GameObjects.Image {
  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    texture: string,
    /** Sway phase (rad), from the tile: `hash2(tx, ty, 205) × 2π`. */
    private readonly phase: number,
  ) {
    super(scene, x, y, texture);
  }

  renderWebGL(
    renderer: Phaser.Renderer.WebGL.WebGLRenderer,
    src: Phaser.GameObjects.Image,
    camera: Phaser.Cameras.Scene2D.Camera,
    parentMatrix: Matrix,
  ): void {
    const pipeline = renderer.pipelines.set(this.pipeline, this);
    if (!isSwayPipeline(pipeline) || !swayLightsActive(pipeline) || camera.zoom < TERRAIN_LOOK.swayMinZoom || this.parentContainer || bushNeedsPlainPath(this)) {
      // Phaser mixes `renderWebGL` into Image.prototype; its typings omit it from the class.
      (Phaser.GameObjects.Image.prototype as unknown as ImageRender).renderWebGL.call(this, renderer, src, camera, parentMatrix);
      return;
    }
    camera.addToRenderList(this);
    // Binds the texture and normal map; folds flipX into the normal matrix. The flip mirrors the texcoords only (bushQuad).
    pipeline.setGameObject(this, this.frame);
    const f = this.frame;
    const w = f.cutWidth * Math.abs(this.scaleX);
    const h = f.cutHeight * Math.abs(this.scaleY);
    const q = bushQuad(w, h, this.originX, this.originY, f, this.flipX, camera.zoom);
    const m = (camera as unknown as { matrix: Matrix }).matrix;
    const ox = this.x - camera.scrollX * this.scrollFactorX;
    const oy = this.y - camera.scrollY * this.scrollFactorY;
    for (const c of q) {
      const lx = c.x;
      c.x = m.getX(ox + lx, oy + c.y);
      c.y = m.getY(ox + lx, oy + c.y);
    }
    const tint = Phaser.Renderer.WebGL.Utils.getTintAppendFloatAlpha(this.tintTopLeft, camera.alpha * this.alpha);
    writeSwayQuad(pipeline as unknown as SwayTarget, this, q[0], q[1], q[2], q[3], tint, this.phase, f.glTexture);
  }
}
