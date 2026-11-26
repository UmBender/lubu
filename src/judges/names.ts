// Names of problems and contests as the comp writes them versus as the
// judges do (ADR-T04-2).

/** Lowercase, apostrophes dropped, other non-letters as spaces, spaces collapsed. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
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

/** Words before "round" that still mean a plain Codeforces round. */
const PLAIN = new Set(["codeforces", "beta", "div"]);

/** "div. 1 + div. 2", "div.1+2", "div2", "rated for div. 2" → "1+2" or "2". */
function readDivision(text: string): string | null {
  const found = /div\.?\s*([1-4])(?:\s*\+\s*(?:div\.?\s*)?([1-4]))?/i.exec(text);
  if (found?.[1] === undefined) return null;
  return found[2] === undefined ? found[1] : `${found[1]}+${found[2]}`;
}

export function parseCfContestName(name: string): CfContestName {
  const division = readDivision(name);
  const words = normalizeName(name)
    .split(" ")
    .filter((w) => w !== "");
  const educational = words.some((w) => w.startsWith("educat"));
  const keys: CfRoundKey[] = [];
  words.forEach((word, i) => {
    const number = Number(words[i + 1]);
    if (word !== "round" || !Number.isInteger(number) || number <= 0) return;
    const before = words[i - 1] ?? "codeforces";
    let series: string;
    if (educational && (before === "codeforces" || before.startsWith("educat"))) {
      series = "educational";
    } else if (before === "global") series = "global";
    else if (PLAIN.has(before) || /^\d+$/.test(before)) series = "codeforces";
    else series = before;
    keys.push({ series, number });
  });
  // A bare number ("1002", "998 div.3") is a Codeforces round.
  const first = words[0];
  if (keys.length === 0 && first !== undefined && /^\d+$/.test(first)) {
    keys.push({ series: "codeforces", number: Number(first) });
  }
  return { keys, division, words };
}

export type CfRoundMatch =
  { contestId: number; reason: null } | { contestId: null; reason: string };

const IGNORED_WORDS = new Set(["div", "1", "2", "3", "4", "rated", "for"]);

/** The single Codeforces contest a comp contest name points to. */
export function matchCfRound(
  lookup: { contestName: string; division: string | null },
  contests: readonly { id: number; name: string }[],
): CfRoundMatch {
  const wanted = parseCfContestName(lookup.contestName);
  const division = lookup.division ?? wanted.division;
  const parsed = contests.map((c) => ({ id: c.id, name: c.name, ...parseCfContestName(c.name) }));
  let candidates: typeof parsed;
  if (wanted.keys.length > 0) {
    candidates = parsed.filter((c) =>
      c.keys.some((k) => wanted.keys.some((w) => w.series === k.series && w.number === k.number)),
    );
  } else {
    // No round number ("good bye 2025"): every word must appear in the name.
    const needed = wanted.words.filter((w) => !IGNORED_WORDS.has(w));
    candidates =
      needed.length === 0 ? [] : parsed.filter((c) => needed.every((w) => c.words.includes(w)));
  }
  if (wanted.keys.length === 0 && candidates.length > 1) {
    // "good bye 2025" is "Good Bye 2025", not "Good Bye 2024: 2025 is NEAR".
    const needed = new Set(wanted.words.filter((w) => !IGNORED_WORDS.has(w)));
    const exact = candidates.filter(
      (c) => new Set(c.words.filter((w) => !IGNORED_WORDS.has(w))).size === needed.size,
    );
    if (exact.length > 0) candidates = exact;
  }
  if (candidates.length > 1 && division !== null) {
    candidates = candidates.filter((c) => c.division === division);
  }
  const [only] = candidates;
  if (candidates.length === 1 && only !== undefined) return { contestId: only.id, reason: null };
  if (candidates.length === 0) {
    return { contestId: null, reason: `no contest matches "${lookup.contestName}"` };
  }
  return {
    contestId: null,
    reason: `${candidates.length} contests match "${lookup.contestName}": ${candidates
      .map((c) => c.id)
      .join(", ")}`,
  };
}

/** AtCoder Problems' displayed difficulty: low values lifted above zero. */
export function atcoderDifficulty(raw: number): number {
  const shown = raw >= 400 ? raw : 400 / Math.exp(1 - raw / 400);
  return Math.max(1, Math.round(shown));
}

/**
 * Two titles name the same thing: the same words once normalized, ignoring
 * "contest", where words that share their first 5 letters count as equal
 * ("educational" and "educacional").
 */
export function sameTitle(a: string, b: string): boolean {
  const words = (title: string) =>
    normalizeName(title.normalize("NFD").replace(/\p{M}/gu, ""))
      .split(" ")
      .filter((w) => w !== "" && w !== "contest");
  const left = words(a);
  const right = words(b);
  if (left.length === 0 || left.length !== right.length) return false;
  return left.every((w, i) => {
    const other = right[i] ?? "";
    if (w === other) return true;
    const textual = !/\d/.test(w) && !/\d/.test(other);
    return textual && w.length >= 5 && other.length >= 5 && w.slice(0, 5) === other.slice(0, 5);
  });
}
