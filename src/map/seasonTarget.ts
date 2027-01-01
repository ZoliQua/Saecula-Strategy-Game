import type { SeasonGrade } from '../game/seasonGrade';

/** The renderer-facing side of the season look (TileMap implements it; M37). */
export interface SeasonTarget {
  setGrade(g: SeasonGrade): void;
  setWaterCold(v: number): void;
  setSeasonPipelines(on: boolean): void;
}
