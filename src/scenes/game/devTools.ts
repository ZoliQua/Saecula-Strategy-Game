import { playerWallet, uiWallet } from '../../ecs/research';
import type { PlayerManager } from '../../game/PlayerManager';
import { WEATHER_KINDS, type Weather } from '../../game/weather';
import type { WildlifeStats } from '../../ecs/systems/WildlifeSystem';
import type { TrailStats } from '../../ecs/systems/trails/trailView';
import type { WindStats } from '../../ecs/systems/WindFxSystem';
import type { BuildingLifeStats } from '../../ecs/systems/BuildingFxSystem';
import type { CarryFxSystem, CarryStats } from '../../ecs/systems/CarryFxSystem';
import type { SlotId } from '../../save/storage';
import { AIThoughtsOverlay, type AIThoughtSource } from '../../ui/dev/AIThoughtsOverlay';

/** The render-only effects the dev hooks reach. */
export interface DevFx {
  readonly wildlife: { debugBringHerd(): boolean; stats(): WildlifeStats };
  readonly trails: { setDevEnabled(on: boolean): void; stats(): TrailStats };
  readonly wind: { setDevEnabled(on: boolean): void; stats(): WindStats };
  readonly buildings: { setDevEnabled(on: boolean): void; stats(): BuildingLifeStats };
  readonly carry: CarryFxSystem;
}

/**
 * Dev builds only (GameScene imports this module behind
 * import.meta.env.DEV, so production bundles never contain it): the AI
 * thoughts overlay (` / F9, or window.__aiThoughts(on)) and a game-speed
 * hook (window.__timeScale(n), 0.25..16) and a resource grant
 * (window.__grant(playerId, amount): `amount` more of each resource)
 * and save hooks (window.__saveNow(slot) / window.__loadSlot(slot), slot
 * 1..5 or 'auto') and a weather override (window.__weather('storm'),
 * any of WEATHER_KINDS, or no argument for the seeded schedule; M37) and
 * the wildlife hooks (window.__wildlife('herd') brings the nearest herd
 * into sight, window.__wildlife('stats') counts what shows; M38) and the
 * trail hooks (window.__trails('stats') counts the live marks and recent
 * emissions; 'off' / 'on' switch the trails for a perf baseline, not a
 * setting and not saved; M39) and the wind hook (window.__wind('stats')
 * reports the strength, direction, autumn weight and live leaves; 'off' /
 * 'on' switch the bend and the leaves for a perf baseline, not a setting
 * and not saved; M40) and the building-life hook (window.__buildfx('stats')
 * counts scaffolds, ghosts, scaffold textures, flag cloths and sparks;
 * 'off' / 'on' switch them for a perf baseline, not a setting; M41) and the
 * loads-and-remains hook (window.__remains('stats') counts the shown loads
 * and the corpses; 'off' / 'on' switch them for a perf baseline, not a
 * setting; M42).
 * Returns the cleanup.
 */
export function mountDevTools(
  sources: () => readonly AIThoughtSource[],
  setTimeScale: (scale: number) => void,
  players: PlayerManager,
  saves: { saveNow(slot: SlotId): Promise<unknown>; loadSlot(slot: SlotId): Promise<unknown> },
  forceWeather: (w: Weather | null) => void = () => undefined,
  fx: () => DevFx | null = () => null,
): () => void {
  const overlay = new AIThoughtsOverlay(sources);
  const w = window as unknown as {
    __aiThoughts?: (on?: boolean) => void;
    __timeScale?: (n: number) => void;
    __grant?: (playerId: number, amount: number) => void;
    __saveNow?: (slot?: SlotId) => Promise<unknown>;
    __loadSlot?: (slot?: SlotId) => Promise<unknown>;
    __weather?: (w?: string) => void;
    __wildlife?: (cmd?: string) => boolean | WildlifeStats | null;
    __trails?: (cmd?: string) => TrailStats | null;
    __wind?: (cmd?: string) => WindStats | null;
    __buildfx?: (cmd?: string) => BuildingLifeStats | null;
    __remains?: (cmd?: string) => CarryStats | null;
  };
  w.__aiThoughts = (on) => overlay.toggle(on);
  w.__timeScale = (n) => setTimeScale(Math.min(16, Math.max(0.25, n)));
  w.__grant = (playerId, amount) => {
    const p = players.get(playerId);
    if (!p || !Number.isFinite(amount)) return;
    // The human's stockpile lives in the UI store, an AI's on its Player.
    const wallet = p.isHuman ? uiWallet() : playerWallet(p);
    const r = wallet.get();
    wallet.set({ food: r.food + amount, wood: r.wood + amount, gold: r.gold + amount });
  };
  w.__saveNow = (slot = 1) => saves.saveNow(slot);
  w.__loadSlot = (slot = 1) => saves.loadSlot(slot);
  w.__weather = (name) => {
    const forced = WEATHER_KINDS.find((k) => k === name);
    if (name !== undefined && !forced) return;
    forceWeather(forced ?? null);
  };
  w.__wildlife = (cmd = 'stats') => {
    const sys = fx()?.wildlife;
    if (!sys) return null;
    return cmd === 'herd' ? sys.debugBringHerd() : sys.stats();
  };
  w.__trails = (cmd = 'stats') => {
    const sys = fx()?.trails;
    if (!sys) return null;
    if (cmd === 'off' || cmd === 'on') sys.setDevEnabled(cmd === 'on');
    return sys.stats();
  };
  w.__wind = (cmd = 'stats') => {
    const sys = fx()?.wind;
    if (!sys) return null;
    if (cmd === 'off' || cmd === 'on') sys.setDevEnabled(cmd === 'on');
    return sys.stats();
  };
  w.__buildfx = (cmd = 'stats') => {
    const sys = fx()?.buildings;
    if (!sys) return null;
    if (cmd === 'off' || cmd === 'on') sys.setDevEnabled(cmd === 'on');
    return sys.stats();
  };
  w.__remains = (cmd = 'stats') => {
    const sys = fx()?.carry;
    if (!sys) return null;
    if (cmd === 'off' || cmd === 'on') sys.setDevEnabled(cmd === 'on');
    return sys.stats();
  };
  return () => {
    overlay.destroy();
    setTimeScale(1);
    delete w.__aiThoughts;
    delete w.__timeScale;
    delete w.__grant;
    delete w.__saveNow;
    delete w.__loadSlot;
    delete w.__weather;
    delete w.__wildlife;
    delete w.__trails;
    delete w.__wind;
    delete w.__buildfx;
    delete w.__remains;
  };
}
