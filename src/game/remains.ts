import { REMAINS } from '../config/visualCarry';
import { isNavalType } from '../config/balance';
import { ANIM_FRAMES, frameContent, unitSheetLayout } from '../iso/art/units/layout';
import type { UnitType } from '../types';

/**
 * M42 — the remains of fallen land units: who leaves them, how they fade, and
 * the capped book of corpses. Pure: no engine, no randomness (view only).
 */

/** Land units leave remains; ships sink and the king (M19) does not. */
export function remainsEligible(unitType: UnitType): boolean {
  return !isNavalType(unitType) && unitType !== 'king';
}

/** Whether sheet frame `frame` is the last frame of the fall. */
export function isLastDeathFrame(unitType: UnitType, frame: number): boolean {
  const c = frameContent(unitSheetLayout(unitType), frame);
  return c.anim === 'death' && c.i === ANIM_FRAMES.death - 1;
}

/** 1 until `fadeAtMs`, then linear to 0 over `REMAINS.fadeMs` (same clock for both). */
export function remainsAlpha(ageMs: number, fadeAtMs: number): number {
  if (ageMs <= fadeAtMs) return 1;
  const t = (ageMs - fadeAtMs) / REMAINS.fadeMs;
  return t >= 1 ? 0 : 1 - t;
}

/** Each RGB channel × k, rounded. */
export function darken(color: number, k: number): number {
  const ch = (shift: number) => Math.min(255, Math.max(0, Math.round(((color >> shift) & 0xff) * k)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

interface Entry<T> {
  readonly item: T;
  readonly born: number;
  fadeAt: number;
}

/**
 * The corpses on the ground, oldest first. At most `REMAINS.max` stay solid:
 * each add past it starts the oldest solid one's fade now; past
 * `REMAINS.hardMax` the oldest are dropped at once. Time is game time, so a
 * paused clock freezes every fade.
 */
export class RemainsBook<T> {
  private entries: Entry<T>[] = [];
  /** The latest time the book was told (solid is counted against it). */
  private now = -Infinity;

  /** Adds an item; returns the items dropped past the hard ceiling (oldest first). */
  add(item: T, nowMs: number): T[] {
    this.now = Math.max(this.now, nowMs);
    this.entries.push({ item, born: nowMs, fadeAt: nowMs + REMAINS.lifeMs });
    let solid = this.solidAt(this.now);
    for (const e of this.entries) {
      if (solid <= REMAINS.max) break;
      if (e.fadeAt > this.now) {
        e.fadeAt = this.now;
        solid--;
      }
    }
    const over = this.entries.length - REMAINS.hardMax;
    return over > 0 ? this.entries.splice(0, over).map((e) => e.item) : [];
  }

  /** Removes and returns the items whose fade has run out. */
  sweep(nowMs: number): T[] {
    this.now = Math.max(this.now, nowMs);
    const gone: T[] = [];
    this.entries = this.entries.filter((e) => {
      if (remainsAlpha(nowMs, e.fadeAt) > 0) return true;
      gone.push(e.item);
      return false;
    });
    return gone;
  }

  /** Visits every item with its alpha at `nowMs` (oldest first). */
  forEach(nowMs: number, fn: (item: T, alpha: number) => void): void {
    this.now = Math.max(this.now, nowMs);
    for (const e of this.entries) fn(e.item, remainsAlpha(nowMs, e.fadeAt));
  }

  /** Removes and returns the matching items. */
  drop(pred: (item: T) => boolean): T[] {
    const gone: T[] = [];
    this.entries = this.entries.filter((e) => {
      if (!pred(e.item)) return true;
      gone.push(e.item);
      return false;
    });
    return gone;
  }

  /** Removes and returns every item. */
  clear(): T[] {
    const all = this.entries.map((e) => e.item);
    this.entries = [];
    return all;
  }

  get size(): number {
    return this.entries.length;
  }

  /** Items not yet fading at the latest time the book was told. */
  get solid(): number {
    return this.solidAt(this.now);
  }

  private solidAt(t: number): number {
    let n = 0;
    for (const e of this.entries) if (e.fadeAt > t) n++;
    return n;
  }
}
