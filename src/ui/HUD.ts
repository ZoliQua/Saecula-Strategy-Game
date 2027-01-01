import type Phaser from 'phaser';
import { audio } from '../audio/AudioManager';
import { gameEvents } from '../game/events';
import { hu } from '../i18n/hu';
import { buildingName } from './buildingText';
import type { AgeId } from '../types';
import { el, formatClock, uiRoot } from './dom';
import { dispatchCommand } from './events';
import { icons } from './icons';
import { CommandPanel } from './panels/CommandPanel';
import { ResourceBar } from './panels/ResourceBar';
import { SelectionPanel } from './panels/SelectionPanel';
import { SidePanel } from './panels/SidePanel';
import { SeasonChip } from './panels/SeasonChip';
import { HillClock } from './panels/HillClock';
import { ObjectivesPanel } from './panels/ObjectivesPanel';
import { TimeLimitClock } from './panels/TimeLimitClock';
import { TreatyClock } from './panels/TreatyClock';
import { WonderTimers, wonderCompletedText } from './panels/WonderTimers';
import type { Minimap } from './Minimap';
import { guardPageZoom } from './pageZoomGuard';
import { settingsStore } from './settings';
import { uiStore, type UiStore } from './store';
import './hud.css';

const AGE_NAME: Record<AgeId, string> = {
  1: hu.ages.roman,
  2: hu.ages.medieval,
  3: hu.ages.enlightenment,
};

/**
 * A toast's look: 'alert' (the warm red default), 'ok' (amber, for a
 * success such as a stored save) or 'error' (the alert look plus the
 * error sound: a refused command).
 */
export type ToastTone = 'alert' | 'ok' | 'error';

/** The toast of the HUD on screen, if any (showHudNotice). */
let noticeSink: ((message: string, tone: ToastTone) => void) | null = null;

/** A toast on the in-game HUD from game-side code (save notices); dropped when no HUD is up. */
export function showHudNotice(message: string, tone: ToastTone = 'alert'): void {
  noticeSink?.(message, tone);
}

/**
 * In-game HUD as a DOM overlay above the Phaser canvas. Reads only the
 * Zustand UI store and sends intents through the store / event bus,
 * exactly like the old Phaser HUD did.
 */
export class Hud {
  private readonly root: HTMLElement;
  private readonly resources = new ResourceBar();
  private readonly selection: SelectionPanel;
  private readonly commands: CommandPanel;
  private readonly wonderTimers = new WonderTimers();
  private readonly objectives = new ObjectivesPanel();
  private readonly timeLimit = new TimeLimitClock(() => this.toast(hu.hud.timeLimitFinal, 'ok'));
  /** The treaty countdown (M16); its end is announced with the war horn. */
  private readonly treaty = new TreatyClock(() => {
    audio().playSFX('notification_attacked');
    this.toast(hu.treaty.ended);
  });
  /** King of the Hill's clocks (M19). */
  private readonly hill = new HillClock();
  /** Season and weather by the clock (M37). */
  private readonly seasonChip = new SeasonChip();
  private readonly side = new SidePanel();
  private readonly dockWatch: ResizeObserver | null;
  /** Removes the page-zoom guard (a pinch over a HUD card must not zoom the browser page). */
  private readonly unguardZoom: () => void;
  private readonly ageChip: HTMLElement;
  /** M31: the match speed, a button that steps it. */
  private readonly speedChip: HTMLButtonElement;
  private readonly clock: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly toasts: HTMLElement;
  private readonly minimapSlot: HTMLElement;
  private readonly unsubscribe: () => void;
  private readonly unsubscribeAge: () => void;
  private readonly unsubscribeResearch: () => void;
  private readonly unsubscribeWonders: () => void;
  private minimap: Minimap | null = null;
  /** Owners on the human's side (M16: the human and its allies), for the Wonder toast. */
  private friendly: (ownerId: number) => boolean = (ownerId) => ownerId === 1;
  private lastToast = '';
  private lastToastAt = 0;
  private readonly notice = (message: string, tone: ToastTone): void => this.toast(message, tone);

  constructor(textures: Phaser.Textures.TextureManager) {
    this.selection = new SelectionPanel(textures);
    this.commands = new CommandPanel(textures, (m, tone) => this.toast(m, tone));
    this.ageChip = el('span', { class: 'age-chip' });
    this.clock = el('span', {}, '0:00');
    this.speedChip = el('button', { class: 'speed-chip', type: 'button' }, hu.setup.speedLabel(1));
    const speedTip = (): string => hu.hud.speedTip(settingsStore.getState().keys.speed.label);
    this.speedChip.title = speedTip();
    this.speedChip.addEventListener('mouseenter', () => (this.speedChip.title = speedTip()));
    this.speedChip.addEventListener('click', (e) => {
      e.stopPropagation();
      // A focused button would keep a focus ring and take Space / Enter meant for the game.
      this.speedChip.blur();
      dispatchCommand({ type: 'cycle-speed' });
    });
    this.hint = el('div', { class: 'glass hint' });
    this.toasts = el('div', { class: 'toasts' });
    this.minimapSlot = el('div');

    const top = el(
      'div',
      { class: 'hud-top' },
      el(
        'div',
        { class: 'glass brand anim-in' },
        el('span', { class: 'brand-mark', html: icons.mark }),
        el('span', { class: 'brand-name' }, hu.title),
        this.ageChip,
        hudButton('home-btn', icons.home, () => dispatchCommand({ type: 'camera-home' }), () => hu.hud.homeTip(settingsStore.getState().keys.home.label), hu.hud.home),
      ),
      this.resources.root,
      el('div', { class: 'glass clock anim-in' }, el('span', { html: icons.clock }), this.clock, this.speedChip, this.seasonChip.root),
    );
    const minimapCard = el(
      'div',
      { class: 'glass minimap anim-in' },
      el(
        'div',
        { class: 'panel-title' },
        el('span', {}, hu.hud.minimap),
        el(
          'span',
          { class: 'mm-zoom' },
          hudButton('', icons.minus, () => dispatchCommand({ type: 'camera-zoom', dir: -1 }), () => hu.hud.zoomOut),
          hudButton('', icons.plus, () => dispatchCommand({ type: 'camera-zoom', dir: 1 }), () => hu.hud.zoomIn),
        ),
      ),
      this.minimapSlot,
    );
    const bottom = el('div', { class: 'hud-bottom' }, minimapCard, this.selection.root, this.commands.root);
    const right = el('div', { class: 'hud-right' }, this.objectives.root, this.timeLimit.root, this.treaty.root, this.hill.root, this.wonderTimers.root, this.side.root);
    this.root = el('div', { class: 'hud' }, top, right, this.hint, this.toasts, bottom);
    uiRoot().append(this.root);
    this.unguardZoom = guardPageZoom(uiRoot(), document);
    // The right column ends above the build panel, however tall its grid grows.
    this.dockWatch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.fitDock());
    this.dockWatch?.observe(this.commands.root);
    noticeSink = this.notice;

    this.render(uiStore.getState());
    this.unsubscribe = uiStore.subscribe((s) => this.render(s));
    // Only the human gets the age toast (player 1).
    this.unsubscribeAge = gameEvents.on('ageChanged', ({ playerId, age }) => {
      if (playerId === 1 && (age === 2 || age === 3)) this.toast(hu.hud.ageReached[age]);
    });
    this.unsubscribeResearch = gameEvents.on('researchRejected', ({ playerId }) => {
      if (playerId === 1) this.toast(hu.hud.researchElsewhere, 'error');
    });
    const offCompleted = gameEvents.on('wonderCompleted', ({ playerId }) => {
      this.toast(wonderCompletedText(playerId, this.friendly));
    });
    // Only Wonders the HUD shows a countdown for (not a defeated owner's).
    const offLost = gameEvents.on('wonderLost', ({ entityId }) => {
      if (uiStore.getState().wonders.some((w) => w.entityId === entityId)) this.toast(hu.hud.wonderLost);
    });
    // Conversions involving the human (M11).
    const offConverted = gameEvents.on('unitConverted', ({ fromPlayerId, toPlayerId, unitType }) => {
      const name = hu.units[unitType].toLowerCase();
      if (toPlayerId === 1) {
        audio().playSFX('unit_convert');
        this.toast(hu.hud.convertedToYou(name), 'ok');
      } else if (fromPlayerId === 1) this.toast(hu.hud.convertedFromYou(name));
    });
    this.unsubscribeWonders = () => {
      offCompleted();
      offLost();
      offConverted();
    };
  }

  /** Room the bottom-right build panel takes (its height, the dock margin and a gap), for the right column. */
  private fitDock(): void {
    this.root.style.setProperty('--dock-h', `${this.commands.root.offsetHeight + 14 + 12}px`);
  }

  /** The human's side (M16), set with the minimap once the match is wired. */
  setFriendly(friendly: (ownerId: number) => boolean): void {
    this.friendly = friendly;
  }

  attachMinimap(minimap: Minimap): void {
    this.minimap?.destroy();
    this.minimap = minimap;
    this.minimapSlot.replaceChildren(minimap.canvas);
  }

  /** A command panel hotkey (M30); false when no shown button holds it. */
  pressHotkey(code: string, shift = false): boolean {
    return this.commands.pressHotkey(code, shift);
  }

  update(deltaMs: number): void {
    this.minimap?.update(deltaMs);
  }

  toast(message: string, tone: ToastTone = 'alert'): void {
    const now = performance.now();
    if (message === this.lastToast && now - this.lastToastAt < 1200) return;
    this.lastToast = message;
    this.lastToastAt = now;
    if (tone === 'error') audio().playSFX('ui_error');
    const t = el('div', { class: tone === 'ok' ? 'toast ok' : 'toast' }, message);
    this.toasts.append(t);
    window.setTimeout(() => t.remove(), 2300);
  }

  private render(state: UiStore): void {
    this.resources.render(state);
    this.selection.render(state);
    this.commands.render(state);
    this.objectives.render(state);
    this.timeLimit.render(state);
    this.treaty.render(state);
    this.hill.render(state);
    this.seasonChip.render(state);
    this.wonderTimers.render(state);
    this.side.render(state);
    this.ageChip.textContent = AGE_NAME[state.currentAge];
    this.clock.textContent = formatClock(state.gameTimeMs);
    const speedText = hu.setup.speedLabel(state.gameSpeed);
    if (this.speedChip.textContent !== speedText) this.speedChip.textContent = speedText;
    this.speedChip.classList.toggle('fast', state.gameSpeed > 1);
    if (state.placementBuilding) {
      const base = state.placementBuilding === 'wall' ? hu.hud.wallPlacementHint : hu.hud.placementHint;
      const line = state.wallPreview ? ` · ${hu.hud.wallLineHint(state.wallPreview.segments, state.wallPreview.wood)}` : '';
      this.hint.replaceChildren(el('b', {}, buildingName(state.placementBuilding, state.civ)), ` — ${base}${line}`);
      this.hint.classList.add('show');
    } else {
      this.hint.classList.remove('show');
    }
  }

  destroy(): void {
    if (noticeSink === this.notice) noticeSink = null;
    this.unguardZoom();
    this.unsubscribe();
    this.unsubscribeAge();
    this.unsubscribeResearch();
    this.unsubscribeWonders();
    this.objectives.destroy();
    this.timeLimit.destroy();
    this.treaty.destroy();
    this.hill.destroy();
    this.wonderTimers.destroy();
    this.dockWatch?.disconnect();
    this.side.destroy();
    this.minimap?.destroy();
    this.resources.destroy();
    this.selection.destroy();
    this.commands.destroy();
    this.root.remove();
  }
}

/** A small HUD icon button (with an optional label); its tooltip is read on hover, so it names keys as bound now. */
function hudButton(cls: string, icon: string, onPress: () => void, tip: () => string, label?: string): HTMLButtonElement {
  const button = el('button', { class: cls, type: 'button' }, el('span', { html: icon }), label === undefined ? null : el('span', {}, label));
  button.title = tip();
  button.setAttribute('aria-label', label ?? tip());
  button.addEventListener('mouseenter', () => (button.title = tip()));
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    // A focused button would keep a focus ring and take Space / Enter meant for the game.
    button.blur();
    onPress();
  });
  return button;
}
