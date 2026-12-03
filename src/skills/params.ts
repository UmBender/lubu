// The numbers of skill model version 1 (ADR-T09-1). Changing any of them is
// a new model version, recorded in an ADR that amends ADR-T09-1.

export const MODEL_VERSION = 1;

export const RATING_MIN = 800;
export const RATING_MAX = 3500;

/** Weight multiplier by how far the difficulty can be trusted. */
export const RELIABILITY = {
  "cf-rating": 1,
  atcoder: 0.8,
  "cses-estimate": 0.6,
  "agent-estimate": 0.5,
} as const;

/** AtCoder Problems difficulty → Codeforces rating, linear between points. */
export const ATCODER_TO_CF: readonly (readonly [number, number])[] = [
  [0, 800],
  [400, 1100],
  [800, 1400],
  [1200, 1650],
  [1600, 1900],
  [2000, 2150],
  [2400, 2400],
  [2800, 2700],
];
/** Slope of the AtCoder conversion above the last point. */
export const ATCODER_SLOPE_ABOVE = 0.75;

/** Added to every CSES estimate: CSES users solve more per head than CF's. */
export const CSES_OFFSET = 300;
/** Share of the CSES drop-off correction applied (0.5 = half). */
export const CSES_DROP_OFF = 0.5;

/** Half-life of an observation, in days, and the recency of an undated one. */
export const HALF_LIFE_DAYS = 182.5;
export const UNDATED_RECENCY = 0.5;

/** Failure weight per failed attempt before the AC, and its cap. */
export const FAIL_BEFORE_AC = 0.25;
export const FAIL_BEFORE_AC_CAP = 0.75;
/** Failure weight of a problem tried and never solved. */
export const UNSOLVED_FAIL = 1;
/** Failure weight of an untried problem of a contest I took part in. */
export const MISSED_FAIL = 0.5;

/** Label weight by the level of its node; ideas are specific observations. */
export const LEVEL_WEIGHT = { area: 0.3, topic: 0.6, technique: 1, variation: 1 } as const;
export const IDEA_WEIGHT = 1;
/** Role multipliers (ADR-T03-3). */
export const PRIMARY_ROLE = 1;
export const SECONDARY_ROLE = 0.3;
/** Credit kept per level climbed towards the root. */
export const ANCESTOR_FACTOR = 0.5;

/** Prior of the global estimate and spread of each node's prior around it. */
export const GLOBAL_PRIOR = { mean: 1500, sd: 500 } as const;
export const NODE_PRIOR_SD = 300;

/** Offset of a suggested problem from the estimate, in rating points. */
export const SUGGESTION_OFFSETS = [-200, 0, 200] as const;
