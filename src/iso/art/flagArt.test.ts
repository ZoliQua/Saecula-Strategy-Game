import { beforeAll, describe, expect, it } from 'vitest';
import { FLAGS } from '../../config/visual';
import { ART_SCALE, BUILDING_BOTTOM_PAD } from './canvas';
import { flagArtBytes, flagCell, flagFrame, flagTexturePoint, paintFlagPixels, stampFlagCloths } from './flagArt';
import { installRecordingCanvas, type RecordedCanvas } from './testing/recordingCanvas.testkit';

const cellW = FLAGS.big.w + 4;
const cellH = FLAGS.big.h + 6;
const alpha = (p: { width: number; data: Uint8ClampedArray }, x: number, y: number): number => p.data[(y * p.width + x) * 4 + 3] ?? 0;

function cellPixels(p: ReturnType<typeof paintFlagPixels>, row: number, frame: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < cellH; y++)
    for (let x = 0; x < cellW; x++) {
      const i = ((row * cellH + y) * p.width + frame * cellW + x) * 4;
      for (let c = 0; c < 4; c++) out.push(p.data[i + c] ?? 0);
    }
  return out;
}

const diff = (a: number[], b: number[]): number => a.reduce((s, v, i) => s + Math.abs(v - (b[i] ?? 0)), 0);

describe('flag cloth strip', () => {
  const p = paintFlagPixels();

  it('is deterministic and sized frames × (big.w + 4) by 2 × (big.h + 6)', () => {
    expect(flagCell).toEqual({ w: cellW, h: cellH });
    expect(p.width).toBe(FLAGS.frames * cellW);
    expect(p.height).toBe(2 * cellH);
    expect(Array.from(paintFlagPixels().data)).toEqual(Array.from(p.data));
  });

  it('frame index is row × frames + frame', () => {
    expect(flagFrame(0, 0)).toBe(0);
    expect(flagFrame(0, FLAGS.frames - 1)).toBe(FLAGS.frames - 1);
    expect(flagFrame(1, 0)).toBe(FLAGS.frames);
    expect(flagFrame(1, 3)).toBe(FLAGS.frames + 3);
  });

  it('every cell is non-empty with a transparent outer ring', () => {
    for (let row = 0; row < 2; row++)
      for (let f = 0; f < FLAGS.frames; f++) {
        let inside = 0;
        for (let y = 0; y < cellH; y++)
          for (let x = 0; x < cellW; x++) {
            const a = alpha(p, f * cellW + x, row * cellH + y);
            if (x === 0 || y === 0 || x === cellW - 1 || y === cellH - 1) expect(a).toBe(0);
            else inside += a;
          }
        expect(inside).toBeGreaterThan(0);
      }
  });

  it('the small row cloth is smaller than the big one', () => {
    const area = (row: number): number => cellPixels(p, row, 0).filter((_, i) => i % 4 === 3).reduce((s, a) => s + a, 0);
    expect(area(1)).toBeLessThan(area(0) * 0.7);
  });

  it('is neutral grey (tinted at run time) and brightest at the pole', () => {
    for (let i = 0; i < p.data.length; i += 4) {
      if ((p.data[i + 3] ?? 0) === 0) continue;
      expect(p.data[i]).toBe(p.data[i + 1]);
      expect(p.data[i + 1]).toBe(p.data[i + 2]);
    }
    const hangX = Math.floor(FLAGS.origin.x * cellW) + 2;
    const hangY = Math.floor(FLAGS.origin.y * cellH) + 4;
    const near = p.data[(hangY * p.width + hangX) * 4] ?? 0;
    const far = p.data[(hangY * p.width + hangX + FLAGS.big.w - 8) * 4] ?? 0;
    expect(near).toBeGreaterThan(far);
  });

  it('consecutive frames differ and the wave loops (last → first is a normal step)', () => {
    for (let row = 0 as 0 | 1; row < 2; row = (row + 1) as 0 | 1) {
      const frames = Array.from({ length: FLAGS.frames }, (_, f) => cellPixels(p, row, f));
      const steps = frames.map((fr, f) => diff(fr, frames[(f + 1) % FLAGS.frames] ?? []));
      for (const s of steps) expect(s).toBeGreaterThan(0);
      const loop = steps[FLAGS.frames - 1] ?? 0;
      const mean = steps.slice(0, -1).reduce((s, v) => s + v, 0) / (steps.length - 1);
      expect(loop).toBeLessThan(mean * 1.25);
      // Half a period apart is clearly more than one step.
      expect(diff(frames[0] ?? [], frames[FLAGS.frames / 2] ?? [])).toBeGreaterThan(loop * 1.5);
    }
  });

  it('stays small', () => {
    expect(flagArtBytes()).toBeLessThan(64 * 1024);
  });
});

describe('flag texture points and stamped cloths', () => {
  beforeAll(() => installRecordingCanvas());

  it('maps an anchor onto a trimmed building frame', () => {
    expect(flagTexturePoint(200, 160, { dx: 3, dy: -40, big: true })).toEqual([100 + 3 * ART_SCALE, 160 - BUILDING_BOTTOM_PAD - 40 * ART_SCALE]);
  });

  it('paints each cloth to the right of its anchor (pole side flat at the anchor)', () => {
    const canvas = document.createElement('canvas') as unknown as RecordedCanvas & { getContext(k: string): CanvasRenderingContext2D };
    const ctx = canvas.getContext('2d');
    const anchors = [
      { dx: -10, dy: -50, big: true },
      { dx: 12, dy: -30, big: false },
    ];
    stampFlagCloths(ctx, 160, 140, anchors, 0x3b6fd6);
    const moves = canvas.log.filter((l) => l.startsWith('moveTo('));
    expect(moves).toHaveLength(2);
    const paths = canvas.log.join('\n').split('beginPath()').slice(1);
    expect(paths).toHaveLength(2);
    anchors.forEach((a, i) => {
      const [ax, ay] = flagTexturePoint(160, 140, a);
      expect(moves[i]).toBe(`moveTo(${ax},${ay})`);
      const xs = [...(paths[i] ?? '').matchAll(/(?:To)\(([^)]*)\)/g)].flatMap((m) =>
        (m[1] ?? '').split(',').filter((_, k) => k % 2 === 0).map(Number),
      );
      for (const x of xs) expect(x).toBeGreaterThanOrEqual(ax);
      expect(Math.max(...xs)).toBeCloseTo(ax - 1 + (a.big ? FLAGS.big.w : FLAGS.small.w));
    });
    expect(canvas.log.filter((l) => l === 'fill()')).toHaveLength(2);
  });
});
