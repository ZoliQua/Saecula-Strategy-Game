import type Phaser from 'phaser';
import { WEATHER_ART } from '../../config/visual';
import { makeCanvas, registerCanvas } from './canvas';

/** Texture keys of the weather particles and the fog veil (M37). */
export const WEATHER_KEYS = {
  rain: 'fx_weather_rain',
  splash: 'fx_weather_splash',
  snow: 'fx_weather_snow',
  fog: 'fx_weather_fog',
} as const;

/** RGBA pixels (straight alpha), row-major. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function blank(width: number, height: number): Pixels {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function put(p: Pixels, x: number, y: number, color: number, alpha: number): void {
  const i = (y * p.width + x) * 4;
  p.data[i] = (color >> 16) & 0xff;
  p.data[i + 1] = (color >> 8) & 0xff;
  p.data[i + 2] = color & 0xff;
  p.data[i + 3] = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
}

/**
 * A falling rain streak, head at the bottom: a bright core column with
 * soft sides, fading up into its motion tail (rotated by the wind at run time).
 */
export function rainStreakPixels(): Pixels {
  const { w, h, color, alpha } = WEATHER_ART.rain;
  const p = blank(w, h);
  const mid = (w - 1) / 2;
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    const along = Math.pow(t, 1.5) * (1 - smooth(0.9, 1, t) * 0.35);
    for (let x = 0; x < w; x++) {
      const side = Math.abs(x - mid) / Math.max(1, mid);
      put(p, x, y, color, alpha * along * (1 - side * 0.7));
    }
  }
  return p;
}

/** A soft snowflake: a round blur with a brighter core (sized and faded per particle). */
export function snowflakePixels(): Pixels {
  const { size, color, alpha } = WEATHER_ART.snow;
  const p = blank(size, size);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x - c, y - c) / (size / 2);
      put(p, x, y, color, alpha * (1 - smooth(0.2, 1, r)) * (0.75 + 0.25 * (1 - smooth(0, 0.35, r))));
    }
  return p;
}

/** A raindrop splash on the ground: a thin flat ring (scaled up and faded per particle). */
export function splashPixels(): Pixels {
  const { w, h, color, alpha } = WEATHER_ART.splash;
  const p = blank(w, h);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const e = Math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2));
      const ring = Math.exp(-(((e - 0.72) / 0.2) ** 2));
      put(p, x, y, color, alpha * ring * (e <= 1 ? 1 : 0));
    }
  return p;
}

/** Lattice hash 0..1 on a `period`-wrapped grid (so the noise tiles). */
function lattice(ix: number, iy: number, period: number, octave: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1) ^ Math.imul(octave + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function valueNoise(u: number, v: number, period: number, octave: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(0, 1, x - ix);
  const fy = smooth(0, 1, y - iy);
  const a = lattice(ix, iy, period, octave);
  const b = lattice(ix + 1, iy, period, octave);
  const c = lattice(ix, iy + 1, period, octave);
  const d = lattice(ix + 1, iy + 1, period, octave);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * The fog veil: seamless, puffy white fbm patches with clear gaps (two
 * layers of it drift across the view, tinted by season at run time).
 */
export function fogVeilPixels(): Pixels {
  const { size, fogCells, fogOctaves, alpha } = WEATHER_ART.fog;
  const p = blank(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let n = 0;
      let amp = 0.5;
      let norm = 0;
      for (let o = 0; o < fogOctaves; o++) {
        n += amp * valueNoise(x / size, y / size, fogCells << o, o);
        norm += amp;
        amp *= 0.5;
      }
      put(p, x, y, 0xffffff, alpha * smooth(0.3, 0.78, n / norm));
    }
  return p;
}

export function toCanvas(p: Pixels): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(p.width, p.height);
  const img = ctx.createImageData(p.width, p.height);
  img.data.set(p.data);
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Registers the weather textures once per game (unlit; < 0.3 MB together). */
export function generateWeatherArt(scene: Pick<Phaser.Scene, 'textures'>): void {
  const once = (key: string, paint: () => Pixels): void => {
    if (!scene.textures.exists(key)) registerCanvas(scene, key, toCanvas(paint()));
  };
  once(WEATHER_KEYS.rain, rainStreakPixels);
  once(WEATHER_KEYS.splash, splashPixels);
  once(WEATHER_KEYS.snow, snowflakePixels);
  once(WEATHER_KEYS.fog, fogVeilPixels);
}
