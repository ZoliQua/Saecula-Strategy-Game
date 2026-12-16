import { describe, expect, it } from 'vitest';
import { BUILDING_BALANCE, START_RESOURCES, UNIT_BALANCE } from '../config/balance';
import { victoryAllowed, withSetup } from '../game/GameSetupConfig';
import { GameSetupConfigSchema } from '../save/schema';
import { scenarioKicker } from '../ui/screens/campaignRows';
import type { Resources } from '../types';
import { CHAPTERS, MISSIONS, missionSetup, nextMission, type ScenarioId } from './missions';
import { missionText, scenarioObjectiveText } from './objectiveText';
import { CAMPAIGN_KEY, CampaignProgress, type ProgressStorage } from './progress';

function memory(initial: Record<string, string> = {}): ProgressStorage {
  const data = { ...initial };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

const NEW_IDS = ['salt_mine', 'janissaries', 'winged_hussars'] as const;

/** The human's stock at the mission's start: the normal start plus the mission bonus. */
function startStock(id: ScenarioId): Resources {
  const base = START_RESOURCES.normal;
  const bonus = MISSIONS[id].start.bonus ?? { food: 0, wood: 0, gold: 0 };
  return { food: base.food + bonus.food, wood: base.wood + bonus.wood, gold: base.gold + bonus.gold };
}

function covers(stock: Resources, cost: Resources): boolean {
  return stock.food >= cost.food && stock.wood >= cost.wood && stock.gold >= cost.gold;
}

describe('M24 chapter 3', () => {
  it('is the third chapter, after kings_head', () => {
    expect(CHAPTERS[2]).toEqual([...NEW_IDS]);
    expect(nextMission('kings_head')).toBe('salt_mine');
    expect(nextMission('winged_hussars')).toBeNull();
  });

  it.each(NEW_IDS)('%s is a valid setup the save schema accepts, its victory mode allowed on its map', (id) => {
    const setup = missionSetup(id);
    expect(withSetup(setup, {})).toEqual(setup);
    expect(GameSetupConfigSchema.safeParse(setup).success).toBe(true);
    expect(victoryAllowed(setup.victory, setup.template)).toBe(true);
    expect(setup.allies).toBe(0);
    expect(setup.treatyMin).toBe(0);
  });

  it('the setups as designed: nations, maps, opponents and start ages', () => {
    const pick = (id: ScenarioId) => {
      const s = missionSetup(id);
      return [s.civ, s.aiCivs, s.template, s.mapSize, s.aiCount, s.difficulty, s.victory, MISSIONS[id].start.age ?? 1];
    };
    expect(pick('salt_mine')).toEqual(['polish', 'ottoman', 'meadow', 'medium', 1, 'medium', 'conquest', 1]);
    expect(pick('janissaries')).toEqual(['ottoman', 'mixed', 'fortress', 'medium', 2, 'medium', 'conquest', 2]);
    expect(pick('winged_hussars')).toEqual(['polish', 'ottoman', 'wilderness', 'medium', 2, 'hard', 'conquest', 3]);
  });

  it('the start stock pays for the Hamam and 6 janissaries, and for 8 winged hussars', () => {
    const times = (c: Resources, n: number): Resources => ({ food: c.food * n, wood: c.wood * n, gold: c.gold * n });
    const plus = (a: Resources, b: Resources): Resources => ({ food: a.food + b.food, wood: a.wood + b.wood, gold: a.gold + b.gold });
    expect(covers(startStock('janissaries'), plus(BUILDING_BALANCE.landmark.cost, times(UNIT_BALANCE.janissary.cost, 6)))).toBe(true);
    expect(covers(startStock('winged_hussars'), times(UNIT_BALANCE.winged_hussar.cost, 8))).toBe(true);
  });

  it('objective lines name the nation’s own landmark and units', () => {
    expect(scenarioObjectiveText('salt_mine', 0)).toBe('Lépj be: Középkor');
    expect(scenarioObjectiveText('salt_mine', 1)).toBe('Építs fel: Wieliczkai sóbánya');
    expect(scenarioObjectiveText('salt_mine', 2)).toBe('Gyűjts 1500 egységnyi nyersanyagot: Arany');
    expect(scenarioObjectiveText('janissaries', 0)).toBe('Építs fel: Hamam');
    expect(scenarioObjectiveText('janissaries', 1)).toBe('Képezz 6 egységet: Janicsár');
    expect(scenarioObjectiveText('winged_hussars', 0)).toBe('Tarts ki 20 percig (a városházád álljon)');
    expect(scenarioObjectiveText('winged_hussars', 1)).toBe('Képezz 8 egységet: Szárnyas huszár');
  });

  it('every new mission has its texts; only the last one closes the campaign', () => {
    for (const id of NEW_IDS) {
      const t = missionText(id);
      for (const s of [t.title, t.place, t.briefing, t.victory, t.defeat]) expect(s.length, id).toBeGreaterThan(5);
    }
    expect(missionText('winged_hussars').victory).toContain('teljesítetted a kampányt');
    expect(missionText('kings_head').victory).not.toContain('teljesítetted a kampányt');
  });

  it('briefing kickers number on: 7–9', () => {
    expect(NEW_IDS.map(scenarioKicker)).toEqual(['7. küldetés', '8. küldetés', '9. küldetés']);
  });

  it('chapter 3 unlocks in order after mission 6; older stored progress opens it', () => {
    const six = ['first_monastery', 'border_guards', 'age_of_wonders', 'new_shores', 'hansa_roads', 'kings_head'];
    const p = new CampaignProgress(memory({ [CAMPAIGN_KEY]: JSON.stringify({ completed: six }) }));
    expect(NEW_IDS.map((id) => p.status(id))).toEqual(['available', 'locked', 'locked']);
    p.markCompleted('salt_mine');
    p.markCompleted('janissaries');
    expect(p.status('winged_hussars')).toBe('available');
    const five = new CampaignProgress(memory({ [CAMPAIGN_KEY]: JSON.stringify({ completed: six.slice(0, 5) }) }));
    expect(five.status('salt_mine')).toBe('locked');
  });
});
