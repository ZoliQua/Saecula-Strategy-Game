import type Phaser from 'phaser';
import { UNIT_SPECS } from '../../ecs/archetypes/unit';
import { effectiveUnitStats } from '../../game/modifiers';
import { hu } from '../../i18n/hu';
import { buildingName, buildingRole } from '../buildingText';
import { decorKeys } from '../../iso/textures';
import { el } from '../dom';
import { dispatchCommand } from '../events';
import { icons, type IconName } from '../icons';
import { type SelectedBuildingInfo, type SelectedEntityInfo, type UiStore } from '../store';
import { buildingThumbnail, thumbnail, unitThumbnail } from '../thumbnails';
import { DeleteButton } from './DeleteButton';
import { MarketPanel } from './MarketPanel';
import { StanceButtons } from './StanceButtons';
import { cargoLine, UnloadButton } from './UnloadButton';
import { BellButton, shelterLine } from './BellButton';
import { formatStat, playerColor, playerColorCss } from '../format';
import { keysHint } from '../keymap';
import { settingsStore } from '../settings';
import type { CivId, TechId } from '../../types';

const RESOURCE_PORTRAIT: Record<'food' | 'wood' | 'gold', { key: string; frame?: number }> = {
  food: { key: decorKeys.bush(0) },
  /** A broadleaf frame of the tree atlas. */
  wood: { key: decorKeys.trees, frame: 2 },
  gold: { key: decorKeys.gold(0) },
};

/** Bottom-centre card describing the primary selection. */
export class SelectionPanel {
  readonly root: HTMLElement;
  private readonly portrait: HTMLElement;
  private readonly body: HTMLElement;
  private readonly deleteButton = new DeleteButton();
  private readonly unloadButton = new UnloadButton();
  private readonly bellButton = new BellButton();
  private readonly marketPanel = new MarketPanel();
  private readonly stanceButtons = new StanceButtons();
  private identity = '';
  private bodyKey = '';

  constructor(private readonly textures: Phaser.Textures.TextureManager) {
    this.portrait = el('div', { class: 'portrait empty' });
    this.body = el('div', { class: 'sel-body' });
    const main = el('div', { class: 'sel-main' }, this.body, this.stanceButtons.row, this.marketPanel.row, this.deleteButton.row, this.unloadButton.row, this.bellButton.row);
    this.root = el('div', { class: 'glass selection anim-in' }, this.portrait, main);
  }

  render(state: UiStore): void {
    const sel = state.selectedEntity;
    this.deleteButton.render(sel, state.deleteArmedId, state.deleteArmedPct);
    this.unloadButton.render(sel);
    this.bellButton.render(sel);
    this.stanceButtons.render(state.selectionStance);
    this.marketPanel.render(sel, state.marketQuotes, state.resources);
    // The building portrait follows its age style, so a re-skin refreshes it.
    const identity = sel ? `${sel.kind}:${sel.id}:${sel.kind === 'building' ? (sel.textureKey ?? '') : ''}` : 'none';
    if (identity !== this.identity) {
      this.identity = identity;
      this.setPortrait(sel);
    }
    // Only rebuild when the shown data changes, so clicks on queue items
    // aren't lost to a re-render between pointerdown and click.
    // The idle hint names the current pan keys and command gesture, so a change (made while paused) shows on the next render.
    const settings = settingsStore.getState();
    const keysLabel = hu.hud.controls(keysHint(settings.keys), hu.settings.gestureKey[settings.controls.commandGesture]);
    const key = `${JSON.stringify(sel)}#${state.selectionCount}#${state.researchedTechs.length}#${keysLabel}`;
    if (key === this.bodyKey) return;
    this.bodyKey = key;
    this.body.replaceChildren(...this.bodyFor(sel, state.selectionCount, state.researchedTechs, keysLabel));
  }

  private setPortrait(sel: SelectedEntityInfo | null): void {
    this.portrait.replaceChildren();
    this.portrait.classList.toggle('empty', !sel);
    if (!sel) return;
    const src =
      sel.kind === 'unit'
        ? unitThumbnail(sel.unitType, sel.civ, playerColor(sel.ownerId))
        : sel.kind === 'building'
          ? this.buildingPicture(sel)
          : thumbnail(this.textures, RESOURCE_PORTRAIT[sel.resourceType].key, RESOURCE_PORTRAIT[sel.resourceType].frame);
    if (src) this.portrait.append(el('img', { src, alt: '' }));
  }

  private bodyFor(sel: SelectedEntityInfo | null, count: number, researched: readonly TechId[], keysLabel: string): Node[] {
    if (!sel) {
      return [
        el('div', { class: 'sel-head' }, el('span', { class: 'sel-name' }, hu.hud.noSelection)),
        el('p', { class: 'sel-hint' }, hu.hud.noSelectionHint),
        el('p', { class: 'sel-hint', style: 'color:var(--ink-3)' }, keysLabel),
      ];
    }
    if (sel.kind === 'resource') {
      return [
        head(hu.resourceNodes[sel.resourceType], hu.resources[sel.resourceType]),
        bar(sel.amount, sel.maxAmount, hu.hud.amount, 'build'),
        stats([[sel.resourceType, hu.resources[sel.resourceType], `${sel.amount}`]]),
      ];
    }
    const own = sel.ownerId === 1;
    // An ally's (M16) is neither own nor enemy: labelled "Szövetséges", its technologies stay private.
    const relation: Relation = own ? 'own' : sel.ally ? 'ally' : 'enemy';
    const more = count > 1 ? `+${count - 1} ${hu.hud.selectedMore}` : undefined;
    if (sel.kind === 'unit') {
      const spec = UNIT_SPECS[sel.unitType];
      // Technology bonuses are only known for the human's own units; the owner's civ bonus is public.
      const eff = effectiveUnitStats({ researched: new Set(own ? researched : []), civ: sel.civ }, sel.unitType);
      const base = spec.balance;
      const attackBonus = eff.meleeAtk - base.meleeAtk + (eff.pierceAtk - base.pierceAtk);
      const rows: Array<[IconName, string, string]> = [
        ['sword', hu.hud.attack, withBonus(spec.damage, attackBonus)],
        ['range', hu.hud.range, `${spec.range}`],
        ['speed', hu.hud.speed, `${formatStat(spec.speed)}${eff.speedMultiplier !== 1 ? ` (+${Math.round((eff.speedMultiplier - 1) * 100)}%)` : ''}`],
      ];
      const meleeDefBonus = eff.meleeDef - base.meleeDef;
      const pierceDefBonus = eff.pierceDef - base.pierceDef;
      rows.push([
        'range',
        hu.hud.armor,
        `${withBonus(base.meleeDef, meleeDefBonus)} / ${withBonus(base.pierceDef, pierceDefBonus)}`,
      ]);
      if (sel.carrying) rows.push([sel.carrying.type, hu.hud.carrying, `${sel.carrying.amount}`]);
      if (sel.cargo !== undefined) rows.push(['pop', hu.hud.cargo, cargoLine(sel.cargo)]);
      const nodes: Node[] = [
        head(hu.units[sel.unitType], sel.repairing ? hu.hud.repairing : hu.unitRoles[sel.unitType], owner(sel.ownerId, sel.civ, relation), more),
        bar(sel.hp.current, sel.hp.max, hu.hud.hp),
        stats(rows),
      ];
      // A trader's route (M17): only the owner sees where its carts go.
      if (sel.trader && own) nodes.push(el('p', { class: 'sel-hint sel-route' }, routeText(sel.route)));
      return nodes;
    }
    const nodes: Node[] = [head(buildingName(sel.buildingType, sel.civ), buildingRole(sel.buildingType, sel.civ), owner(sel.ownerId, sel.civ, relation), more)];
    if (sel.constructionProgress !== undefined) {
      nodes.push(bar(Math.round(sel.constructionProgress * 100), 100, hu.hud.underConstruction, 'build', '%'));
    } else {
      nodes.push(bar(sel.hp.current, sel.hp.max, hu.hud.hp));
    }
    // The town bell (M36): only the owner sees who shelters inside.
    if (sel.shelter && own) nodes.push(stats([['pop', hu.hud.sheltered, shelterLine(sel.shelter.inside)]]));
    if (sel.queue && sel.queue.length > 0) nodes.push(this.queue(sel));
    if (sel.research && own) nodes.push(this.research(sel));
    return nodes;
  }

  private research(sel: Extract<SelectedEntityInfo, { kind: 'building' }>): Node {
    const research = sel.research;
    if (!research) return el('div');
    const name = hu.techs[research.techId].name;
    const item = el(
      'div',
      { class: 'q-item', title: name },
      el('span', { class: 'q-fill', style: `height:${Math.round(research.progress * 100)}%` }),
      el('img', { src: this.buildingPicture(sel), alt: '' }),
    );
    item.addEventListener('click', () => dispatchCommand({ type: 'cancel-research', buildingId: sel.id }));
    return el(
      'div',
      { class: 'queue' },
      item,
      bar(Math.round(research.progress * 100), 100, `${hu.hud.researching}: ${name}`, 'build', '%'),
    );
  }

  /** Training queue in the building owner's civ and colour (an enemy barracks shows the enemy's soldiers). */
  private queue(sel: SelectedBuildingInfo): Node {
    const row = el('div', { class: 'queue' }, el('span', { class: 'panel-title' }, hu.hud.queue));
    const trainerId = sel.id;
    const color = playerColor(sel.ownerId);
    (sel.queue ?? []).forEach((entry, index) => {
      const fill = el('span', { class: 'q-fill', style: `height:${Math.round(entry.progress * 100)}%` });
      const item = el(
        'div',
        { class: 'q-item', title: hu.hud.queueItemTip(hu.units[entry.unitType]) },
        fill,
        el('img', { src: unitThumbnail(entry.unitType, sel.civ, color), alt: '' }),
      );
      item.addEventListener('click', (e) =>
        dispatchCommand(e.shiftKey ? { type: 'cancel-queue-all', trainerId } : { type: 'cancel-queue', trainerId, index }),
      );
      row.append(item);
    });
    return row;
  }

  destroy(): void {
    this.root.remove();
  }

  /** The building as drawn (age style, civ, team colour); its owner's age-1 base art before it has a sprite. */
  private buildingPicture(sel: SelectedBuildingInfo): string {
    return sel.textureKey
      ? thumbnail(this.textures, sel.textureKey, undefined, playerColor(sel.ownerId))
      : buildingThumbnail(this.textures, sel.buildingType, 1, sel.civ, sel.ownerId);
  }
}

function head(name: string, role: string, badge?: Node, more?: string): Node {
  return el(
    'div',
    { class: 'sel-head' },
    el('span', { class: 'sel-name' }, name),
    el('span', { class: 'sel-role' }, role),
    badge ?? null,
    more ? el('span', { class: 'sel-tag' }, more) : null,
  );
}

/** Whose the selection is, from the human's side (M16 adds allies). */
export type Relation = 'own' | 'ally' | 'enemy';

/** Owner badge: the player's colour swatch and civ name, marked when it is an enemy's or an ally's (M16). */
function owner(ownerId: number, civ: CivId, relation: Relation): Node {
  const mark = relation === 'own' ? '' : ` ${relation}`;
  return el(
    'span',
    { class: `sel-owner${mark}`, title: `${hu.hud.owner}: ${hu.civs[civ]}`, style: `--owner:${playerColorCss(ownerId)}` },
    el('i', { class: 'sel-swatch' }),
    el('span', {}, hu.civs[civ]),
    relation === 'enemy' ? el('span', { class: 'sel-enemy' }, hu.hud.enemy) : null,
    relation === 'ally' ? el('span', { class: 'sel-ally' }, hu.hud.ally) : null,
  );
}

function bar(current: number, max: number, label: string, variant?: 'build', suffix = ''): Node {
  const pct = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
  const cls = variant ?? (pct > 0.5 ? '' : pct > 0.25 ? 'mid' : 'low');
  return el(
    'div',
    { class: 'hp' },
    el('span', {}, label),
    el('span', { class: `hp-bar ${cls}` }, el('i', { style: `width:${pct * 100}%` })),
    el('b', {}, suffix ? `${current}${suffix}` : `${current} / ${max}`),
  );
}

/** "Útvonal: Piac ↔ Piac, ~15 arany/út" (M17), or the hint how to set one. */
export function routeText(route: Extract<SelectedEntityInfo, { kind: 'unit' }>['route']): string {
  if (!route) return hu.hud.noRoute;
  const target = route.ally ? hu.hud.routeAlly(hu.buildings[route.target]) : hu.buildings[route.target];
  return `${hu.hud.route}: ${hu.hud.routeLine(hu.buildings[route.home], target, route.gold)}`;
}

function stats(rows: Array<[IconName, string, string]>): Node {
  return el(
    'div',
    { class: 'stats' },
    ...rows.map(([icon, label, value]) =>
      el('span', { class: 'stat', title: label }, el('span', { html: icons[icon] }), el('span', {}, label), el('b', {}, value)),
    ),
  );
}

/** "7" or "7 (+1)" when a technology raised the value. */
function withBonus(base: number, bonus: number): string {
  return bonus > 0 ? `${base} (+${bonus})` : `${base}`;
}
