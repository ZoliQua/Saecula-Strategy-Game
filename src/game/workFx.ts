import { WORK_FX } from '../config/visualTracks';
import { WORK_FRAME_MS } from '../ecs/systems/unitAnim';
import { ANIM_FRAMES } from '../iso/art/units/layout';
import type { ResourceType, UnitType } from '../types';

/** M39 — view-only rhythm and looks of work particles. No gameplay effect. */
export type WorkLook = 'wood' | 'stone' | 'leaf' | 'chaff' | 'splash';

export interface WorkNode {
  readonly type: ResourceType;
  readonly sea?: boolean;
  readonly farm?: boolean;
}

/** Which particle look a worker of `unitType` makes on `node`, or null. */
export function workLookOf(unitType: UnitType, node: WorkNode): WorkLook | null {
  if (unitType === 'fishing_boat') return node.type === 'food' && node.sea ? 'splash' : null;
  if (unitType !== 'villager') return null;
  if (node.type === 'wood') return 'wood';
  if (node.type === 'gold') return 'stone';
  if (node.type === 'food') {
    if (node.farm) return 'chaff';
    return node.sea ? null : 'leaf';
  }
  return null;
}

const CYCLE_MS = WORK_FRAME_MS * ANIM_FRAMES.work;

/**
 * Strike moments (the tool's down-stroke, frame `strikeFrame` of the drawn
 * work swing) in `(prevMs, nowMs]`. `t` is the clock the sprite animates with.
 */
export function strikesBetween(prevMs: number, nowMs: number, phaseMs: number): number {
  if (!Number.isFinite(prevMs) || !Number.isFinite(nowMs) || !Number.isFinite(phaseMs)) return 0;
  if (nowMs <= prevMs) return 0;
  const raw = (WORK_FX.strikeFrame * WORK_FRAME_MS - phaseMs) % CYCLE_MS;
  const a = raw < 0 ? raw + CYCLE_MS : raw;
  return Math.max(0, Math.floor((nowMs - a) / CYCLE_MS) - Math.floor((prevMs - a) / CYCLE_MS));
}

/** Rate limiter: once per `everyMs` per key, `maxPerFrame` per frame. */
export class WorkGate {
  private readonly last = new WeakMap<object, number>();
  private used = 0;

  constructor(
    private readonly everyMs: number,
    private readonly maxPerFrame: number,
  ) {}

  beginFrame(): void {
    this.used = 0;
  }

  allow(key: object, nowMs: number): boolean {
    if (this.used >= this.maxPerFrame) return false;
    const prev = this.last.get(key);
    if (prev !== undefined && nowMs - prev < this.everyMs) return false;
    this.last.set(key, nowMs);
    this.used++;
    return true;
  }

  forget(key: object): void {
    this.last.delete(key);
  }
}
