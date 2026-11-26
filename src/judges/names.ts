// Names of problems and contests as the comp writes them versus as the
// judges do (ADR-T04-2).

/** Lowercase, apostrophes dropped, other non-letters as spaces, spaces collapsed. */
export function normalizeName(name: string): string {
  void name;
  throw new Error("todo");
}

export interface CfRoundKey {
  /** "codeforces", "educational", "global" or the word before "round". */
  series: string;
  number: number;
}

export interface CfContestName {
  /** Every "<series> round <n>" in the name, in order. */
  keys: CfRoundKey[];
  /** "1", "2", "3", "4" or "1+2"; null when the name has none. */
  division: string | null;
  /** The normalized words, for names without a round number. */
  words: string[];
}

export function parseCfContestName(name: string): CfContestName {
  void name;
  throw new Error("todo");
}

export type CfRoundMatch =
  { contestId: number; reason: null } | { contestId: null; reason: string };

/** The single Codeforces contest a comp contest name points to. */
export function matchCfRound(
  lookup: { contestName: string; division: string | null },
  contests: readonly { id: number; name: string }[],
): CfRoundMatch {
  void lookup;
  void contests;
  throw new Error("todo");
}

/** AtCoder Problems' displayed difficulty: low values lifted above zero. */
export function atcoderDifficulty(raw: number): number {
  void raw;
  throw new Error("todo");
}
