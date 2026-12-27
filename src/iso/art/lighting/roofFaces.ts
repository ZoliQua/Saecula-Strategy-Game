import { SNOW_OVERLAY } from '../../../config/visual';
import { dot, N_UP, type Vec3 } from './viewSpace';

type Pt = readonly [number, number];

/**
 * One face of a painted building as the normal layer saw it, in texture
 * px and painter's order (M37 snow on roofs). A face whose normal looks
 * up enough (snowUp) can hold snow; every later face over it, upright or
 * not, hides the snow beneath, exactly as it hides the roof's albedo.
 */
export interface RoofPolygon {
  /** Polygon corners; a polyline when `stroke` is set. */
  readonly pts: readonly Pt[];
  /** Face normal (view space); null for a curved cover (cylinder, dome, pole) that never holds snow. */
  readonly n: Vec3 | null;
  /** A flat ground plate (yard, foundation, field): trodden, patchier snow. */
  readonly ground?: true;
  /** Line width of a stroked cover polyline (legs, spokes, rims). */
  readonly stroke?: number;
}

/** How much a face looks up: 1 flat, ~0.5 for a steep roof, 0 for a wall. */
export function faceUp(face: RoofPolygon): number {
  return face.n ? dot(face.n, N_UP) : 0;
}

/** True when snow settles on the face. */
export function holdsSnow(face: RoofPolygon): boolean {
  return faceUp(face) >= SNOW_OVERLAY.minUp;
}

/** The log from its first snow-holding face on (earlier faces cover nothing), or [] when none holds snow. */
export function snowRelevant(faces: readonly RoofPolygon[]): RoofPolygon[] {
  const first = faces.findIndex(holdsSnow);
  return first < 0 ? [] : faces.slice(first);
}

/** The faces moved by (-left, -top) (a texture trim). */
export function shiftRoofs(faces: readonly RoofPolygon[], left: number, top: number): RoofPolygon[] {
  if (left === 0 && top === 0) return [...faces];
  return faces.map((f) => ({ ...f, pts: f.pts.map(([x, y]) => [x - left, y - top] as const) }));
}
