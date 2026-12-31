import { SCHEMA_VERSION } from '../schema';
import { v1ToV2 } from './v1ToV2';
import { v2ToV3 } from './v2ToV3';
import { v3ToV4 } from './v3ToV4';
import { v4ToV5 } from './v4ToV5';
import { v5ToV6 } from './v5ToV6';
import { v6ToV7 } from './v6ToV7';
import { v7ToV8 } from './v7ToV8';
import { v8ToV9 } from './v8ToV9';
import { v9ToV10 } from './v9ToV10';
import { v10ToV11 } from './v10ToV11';
import { v11ToV12 } from './v11ToV12';
import { v12ToV13 } from './v12ToV13';
import { v13ToV14 } from './v13ToV14';
import { v14ToV15 } from './v14ToV15';
import { v15ToV16 } from './v15ToV16';
import { v16ToV17 } from './v16ToV17';
import { v17ToV18 } from './v17ToV18';
import { v18ToV19 } from './v18ToV19';
import { v19ToV20 } from './v19ToV20';
import { v20ToV21 } from './v20ToV21';
import { v21ToV22 } from './v21ToV22';

/**
 * One schema step: takes a save of version N (the key it is registered
 * under) and returns its content as version N + 1. `migrate` writes the
 * new `schemaVersion`, so a migration only reshapes the data.
 */
export type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

/** Migrations by from-version. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = { 1: v1ToV2, 2: v2ToV3, 3: v3ToV4, 4: v4ToV5, 5: v5ToV6, 6: v6ToV7, 7: v7ToV8, 8: v8ToV9, 9: v9ToV10, 10: v10ToV11, 11: v11ToV12, 12: v12ToV13, 13: v13ToV14, 14: v14ToV15, 15: v15ToV16, 16: v16ToV17, 17: v17ToV18, 18: v18ToV19, 19: v19ToV20, 20: v20ToV21, 21: v21ToV22 };

export type MigrateResult = { ok: true; data: Record<string, unknown> } | { ok: false; reason: 'corrupt' | 'newer' };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Brings a parsed save up to `current`: 'newer' when it was written by a
 * newer game, 'corrupt' when it is not an object with a positive integer
 * `schemaVersion`, a step is missing, or a step throws. Never throws and
 * never mutates `raw`.
 */
export function migrate(
  raw: unknown,
  current: number = SCHEMA_VERSION,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
): MigrateResult {
  if (!isRecord(raw)) return { ok: false, reason: 'corrupt' };
  const version = raw['schemaVersion'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { ok: false, reason: 'corrupt' };
  if (version > current) return { ok: false, reason: 'newer' };
  let data: Record<string, unknown> = raw;
  for (let v = version; v < current; v++) {
    const step = migrations[v];
    if (!step) return { ok: false, reason: 'corrupt' };
    try {
      const next = step({ ...data });
      if (!isRecord(next)) return { ok: false, reason: 'corrupt' };
      data = { ...next, schemaVersion: v + 1 };
    } catch {
      return { ok: false, reason: 'corrupt' };
    }
  }
  return { ok: true, data };
}
