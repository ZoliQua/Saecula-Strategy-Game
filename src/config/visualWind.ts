/**
 * Wind in the foliage (M40). Appearance only: nothing here touches gameplay.
 * Plan decisions are noted per field.
 */
export const WIND = {
  /** Light tag of the wind pipeline (distinct from the other light tags). */
  tag: 8,
  /** Wind strength per weather, 0..1. Fades with `WEATHER.fadeMs` through the weather fade. */
  strength: { clear: 0.25, fog: 0.15, rain: 0.55, storm: 1, snow: 0.3 },
  /** Half-width of the cone (degrees) the wind direction is drawn from, around screen +x (rain slant agrees). */
  dirConeDeg: 50,
  sway: {
    /** Tip lean as a fraction of the reach; lean × strength.clear ≈ today's 0.025 rad tip. */
    lean: 0.09,
    /** Constant downwind lean (fraction of reach, before strength). */
    bias: 0.03,
    /** Oscillation rates (rad/s); today's 0.0011 and 0.0031 per ms. */
    rates: [1.1, 3.1],
    /** Weights of the two oscillations. */
    mix: [0.75, 0.25],
    /** Fraction of the sprite height where the sway starts splitting trunk from crown. */
    splitFrac: 0.42,
    /** Bush sway relative to trees. */
    bushScale: 0.6,
    /** Time wrap (s): a whole number of periods of every rate, so the wrap is seamless. */
    wrapSec: 20 * Math.PI,
  },
  gust: {
    /** Extra strength multiplier at the gust peak (× wind strength). */
    amp: 0.6,
    /** Distance between gust fronts along the wind direction (world px). */
    wavelengthPx: 900,
    /** Front speed (rad/s). */
    rate: 0.3,
    /** Exponent sharpening the gust peaks. */
    sharp: 4,
  },
  leaves: {
    max: 90,
    maxPerFrame: 3,
    /** Leaves per second over the view at full autumn and wind. */
    perSec: 16,
    stormBoost: 2,
    /** Wind floor for the spawn rate, so calm autumn still drops leaves. */
    minWind: 0.35,
    lifeMs: [2400, 3800],
    fallPx: [36, 80],
    driftPxPerSec: 34,
    /** Screen-y share of the drift: the ground plane is foreshortened, so the wind's y lean is halved. */
    driftYFactor: 0.5,
    /** Floor of the downward speed as a share of the fall, so no leaf rises or hovers. */
    minFallFraction: 0.4,
    spinDegPerSec: [90, 260],
    viewMarginPx: 64,
    /** How long the list of seen leaf trees in view is reused before it is collected again (real ms). */
    treeCacheMs: 250,
    /** Side-to-side flutter of a falling leaf (world px/s amplitude and rad/s), like the M37 snow sway. */
    flutterPxPerSec: 9,
    flutterRate: 3.2,
    /** Tumble: the leaf's height follows |cos| of this rate (rad/s), floored at tumbleMin. */
    tumbleRate: [4, 7],
    tumbleMin: 0.4,
    /** Below this zoom a leaf grows to keep its screen size (zoom 0.5 → 1.5×), else it is a speck. */
    holdSizeBelowZoom: 0.75,
    /** Lighter and more saturated than the ground litter, so a falling leaf reads against it. */
    tints: [0xd9a62e, 0xc4642a, 0xe3c14a, 0xf2c94c, 0xe0782f],
  },
} as const;
