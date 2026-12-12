import type Phaser from 'phaser';
import { ALERTS, TILE_HEIGHT, TILE_WIDTH } from '../config/constants';
import { ALERT_PING, CROWN, HILL_MARK } from '../config/visual';
import { HILL } from '../config/balance';
import type { EcsWorld } from '../ecs/world';
import { playerColor } from '../game/Player';
import { livingKings } from '../game/regicide';
import { drawHillGlyph } from '../iso/art/hillArt';
import { drawCrown } from '../iso/art/crown';
import { poly } from '../iso/art/canvas';
import { tileToScreen, type TileCoord } from '../iso/coordinates';
import { css } from '../iso/art/palette';
import { FOG_EXPLORED, FOG_UNEXPLORED, type FogOfWarData } from '../map/FogOfWarData';
import type { MapData } from '../map/MapData';
import { TERRAIN, type TerrainId } from '../map/TerrainTypes';
import { uiStore } from './store';

const REBUILD_INTERVAL_MS = 500;

const TERRAIN_COLOR: Record<TerrainId, number> = {
  [TERRAIN.grass]: 0x5f8f3c,
  [TERRAIN.forest]: 0x2c4c26,
  [TERRAIN.gold_mine]: 0xe2b84a,
  [TERRAIN.berries]: 0xc4505a,
  [TERRAIN.water]: 0x2f6f9a,
  [TERRAIN.fish]: 0x4a8ab4,
  [TERRAIN.cliff]: 0x6a6460,
};

/**
 * Whether the minimap draws an entity of `ownerId`: the human's own and its
 * allies' (M16, `friendly`) always, anyone else's only on a visible tile
 * (or always without fog).
 */
export function minimapShows(ownerId: number, friendly: (ownerId: number) => boolean, visible: () => boolean): boolean {
  return friendly(ownerId) || visible();
}

/** The tiles the minimap puts a crown on (M19): living kings, under the units' own fog rule. */
export function minimapCrowns(world: EcsWorld, friendly: (ownerId: number) => boolean, visible: (at: TileCoord) => boolean): TileCoord[] {
  const tiles: TileCoord[] = [];
  for (const king of livingKings(world)) {
    if (minimapShows(king.owner.playerId, friendly, () => visible(king.position))) tiles.push(king.position);
  }
  return tiles;
}

/**
 * An attack alert's ring (M29) `ageMs` after it was raised, in CSS px: it
 * grows and fades once every ALERT_PING.periodMs; null before it starts and
 * from ALERTS.pingMs on.
 */
export function alertPingRing(ageMs: number): { radius: number; alpha: number } | null {
  if (ageMs < 0 || ageMs >= ALERTS.pingMs) return null;
  const t = (ageMs % ALERT_PING.periodMs) / ALERT_PING.periodMs;
  return { radius: ALERT_PING.minRadius + (ALERT_PING.maxRadius - ALERT_PING.minRadius) * t, alpha: 1 - t };
}

/** The hill's diamond on a minimap `scale` (CSS px per world px): its zone, never too small to find (M19). */
export function minimapHillMark(scale: number): { halfW: number; halfH: number } {
  const halfW = Math.max(HILL_MARK.minimap.minHalfWidth, (HILL.size * TILE_WIDTH * scale) / 2);
  return { halfW, halfH: (halfW * TILE_HEIGHT) / TILE_WIDTH };
}

/**
 * Isometric overview drawn on a DOM canvas. Tiles, fog, units and
 * buildings are repainted twice a second; the camera frustum is
 * redrawn every frame. Clicking or dragging jumps the main camera.
 * The hill's mark (M19) is public: drawn over the fog, from the UI store.
 */
export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly base: HTMLCanvasElement;
  private readonly size: number;
  private readonly dpr: number;
  private readonly scale: number;
  private readonly offsetX: number;
  private readonly offsetY: number;
  private readonly minWorldX: number;
  private elapsed = Number.MAX_SAFE_INTEGER;
  private dragging = false;

  constructor(
    sizeCss: number,
    private readonly world: EcsWorld,
    private readonly mapData: MapData,
    private readonly fog: FogOfWarData | null,
    private readonly camera: Phaser.Cameras.Scene2D.Camera,
    private readonly onJumpTo: (tx: number, ty: number) => void,
    /** Owners always drawn (M16: the human and its allies, in their colour); default the human only. */
    private readonly friendly: (ownerId: number) => boolean = (ownerId) => ownerId === 1,
  ) {
    this.size = sizeCss;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = Math.round(sizeCss * this.dpr);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = this.canvas.width;

    const W = mapData.width;
    const H = mapData.height;
    this.minWorldX = -(H - 1) * (TILE_WIDTH / 2) - TILE_WIDTH / 2;
    const worldWidth = (W + H) * (TILE_WIDTH / 2);
    const worldHeight = (W + H) * (TILE_HEIGHT / 2);
    this.scale = Math.min(sizeCss / worldWidth, sizeCss / worldHeight) * 0.96;
    this.offsetX = (sizeCss - worldWidth * this.scale) / 2;
    this.offsetY = (sizeCss - worldHeight * this.scale) / 2;

    this.canvas.addEventListener('pointerdown', this.onPointer);
    this.canvas.addEventListener('pointermove', this.onPointer);
    window.addEventListener('pointerup', this.onUp);
  }

  private readonly onPointer = (e: PointerEvent): void => {
    if (e.type === 'pointerdown') this.dragging = true;
    if (!this.dragging) return;
    const r = this.canvas.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * this.size;
    const my = ((e.clientY - r.top) / r.height) * this.size;
    const wx = (mx - this.offsetX) / this.scale + this.minWorldX;
    const wy = (my - this.offsetY) / this.scale - TILE_HEIGHT / 2;
    const tx = (wx / (TILE_WIDTH / 2) + wy / (TILE_HEIGHT / 2)) / 2;
    const ty = (wy / (TILE_HEIGHT / 2) - wx / (TILE_WIDTH / 2)) / 2;
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max - 1, Math.round(v)));
    this.onJumpTo(clamp(tx, this.mapData.width), clamp(ty, this.mapData.height));
  };

  private readonly onUp = (): void => {
    this.dragging = false;
  };

  private toMini(sx: number, sy: number): [number, number] {
    return [
      ((sx - this.minWorldX) * this.scale + this.offsetX) * this.dpr,
      ((sy + TILE_HEIGHT / 2) * this.scale + this.offsetY) * this.dpr,
    ];
  }

  update(deltaMs: number): void {
    this.elapsed += deltaMs;
    if (this.elapsed >= REBUILD_INTERVAL_MS) {
      this.rebuild();
      this.elapsed = 0;
    }
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.base, 0, 0);
    const view = this.camera.worldView;
    const [x0, y0] = this.toMini(view.x, view.y);
    const [x1, y1] = this.toMini(view.right, view.bottom);
    ctx.strokeStyle = 'rgba(255,207,143,.95)';
    ctx.lineWidth = 1.5 * this.dpr;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    // Every frame (not in the 500 ms base): the rings pulse smoothly.
    this.drawAlertPings(ctx);
  }

  private rebuild(): void {
    const ctx = this.base.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.base.width, this.base.height);
    const hw = TILE_WIDTH / 2;
    const hh = TILE_HEIGHT / 2;
    const dw = hw * this.scale * this.dpr;
    const dh = hh * this.scale * this.dpr;
    const diamond = (cx: number, cy: number) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - dh);
      ctx.lineTo(cx + dw, cy);
      ctx.lineTo(cx, cy + dh);
      ctx.lineTo(cx - dw, cy);
      ctx.closePath();
      ctx.fill();
    };
    for (let ty = 0; ty < this.mapData.height; ty++) {
      for (let tx = 0; tx < this.mapData.width; tx++) {
        const fogState = this.fog?.get(tx, ty);
        const [cx, cy] = this.toMini((tx - ty) * hw, (tx + ty) * hh);
        if (fogState === FOG_UNEXPLORED) {
          ctx.fillStyle = '#0f1218';
        } else {
          const c = TERRAIN_COLOR[this.mapData.getTile(tx, ty)];
          ctx.fillStyle = css(c, fogState === FOG_EXPLORED ? 0.55 : 1);
        }
        diamond(cx, cy);
      }
    }
    this.drawHillZone(ctx);
    for (const e of this.world.with('owner', 'position')) {
      if (!e.unit && !e.building) continue;
      const fog = this.fog;
      const { tx: ex, ty: ey } = e.position;
      if (!minimapShows(e.owner.playerId, this.friendly, () => !fog || fog.isVisible(ex, ey))) continue;
      const color = playerColor(e.owner.playerId);
      const b = e.building;
      const tx = e.position.tx + (b ? (b.footprint.width - 1) / 2 : 0);
      const ty = e.position.ty + (b ? (b.footprint.height - 1) / 2 : 0);
      const [cx, cy] = this.toMini((tx - ty) * hw, (tx + ty) * hh);
      const r = (b ? 3.2 : 1.8) * this.dpr;
      ctx.fillStyle = css(color);
      ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.lineWidth = this.dpr;
      ctx.beginPath();
      if (b) ctx.rect(cx - r, cy - r, r * 2, r * 2);
      else ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    this.drawHillFlag(ctx);
    // Crowns last, over every dot (M19).
    const fog = this.fog;
    for (const { tx, ty } of minimapCrowns(this.world, this.friendly, (at) => !fog || fog.isVisible(at.tx, at.ty))) {
      const [cx, cy] = this.toMini((tx - ty) * hw, (tx + ty) * hh);
      drawCrown(ctx, cx, cy - CROWN.minimapRise * this.dpr, CROWN.minimapWidth * this.dpr, CROWN.minimapHeight * this.dpr, this.dpr);
    }
  }

  /** The attack alerts' rings (M29), over everything (the view frame too): the human's own places, so over the fog. */
  private drawAlertPings(ctx: CanvasRenderingContext2D): void {
    const now = performance.now();
    for (const alert of uiStore.getState().alerts) {
      const ring = alertPingRing(now - alert.atMs);
      if (!ring) continue;
      const { sx, sy } = tileToScreen(alert.at);
      const [cx, cy] = this.toMini(sx, sy);
      ctx.save();
      ctx.strokeStyle = css(ALERT_PING.color, ring.alpha);
      ctx.lineWidth = ALERT_PING.line * this.dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, ring.radius * this.dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** The zone under the units' dots: solid when held, dashed otherwise. */
  private drawHillZone(ctx: CanvasRenderingContext2D): void {
    const hill = uiStore.getState().hill;
    if (!hill) return;
    const { sx, sy } = tileToScreen(hill.centre);
    const [cx, cy] = this.toMini(sx, sy);
    const { halfW, halfH } = minimapHillMark(this.scale);
    const w = halfW * this.dpr;
    const h = halfH * this.dpr;
    const line = HILL_MARK.minimap.line * this.dpr;
    const color = hill.color ?? HILL_MARK.linen;
    ctx.save();
    poly(ctx, [[cx, cy - h], [cx + w, cy], [cx, cy + h], [cx - w, cy]]);
    ctx.fillStyle = css(color, HILL_MARK.minimap.fill);
    ctx.fill();
    ctx.strokeStyle = css(HILL_MARK.ink);
    ctx.lineWidth = 2 * line;
    ctx.stroke();
    if (hill.status !== 'held') ctx.setLineDash([2 * line, 2 * line]);
    ctx.strokeStyle = css(color);
    ctx.lineWidth = line;
    ctx.stroke();
    ctx.restore();
  }

  /** The glyph on the zone's far corner, over the dots and clear of its middle. */
  private drawHillFlag(ctx: CanvasRenderingContext2D): void {
    const hill = uiStore.getState().hill;
    if (!hill) return;
    const { sx, sy } = tileToScreen(hill.centre);
    const [cx, cy] = this.toMini(sx, sy);
    const { glyphWidth, glyphHeight } = HILL_MARK.minimap;
    const bottom = cy - minimapHillMark(this.scale).halfH * this.dpr;
    drawHillGlyph(ctx, cx, bottom, glyphWidth * this.dpr, glyphHeight * this.dpr, hill.status, hill.color ?? HILL_MARK.linen, this.dpr);
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointer);
    this.canvas.removeEventListener('pointermove', this.onPointer);
    window.removeEventListener('pointerup', this.onUp);
    this.canvas.remove();
  }
}
