import { inferSite, normalizeSite, type SiteMatch } from "./sites.ts";

// Commit subjects of ~/comp, rules G1–G6 of docs/architecture/Inventário
// do comp.md.

export type GrammarRule = "G1" | "G2" | "G3" | "G4" | "G5" | "G6";
export type CommitKind = "contest" | "virtual contest" | "question" | "questions";

export interface CommitClaim {
  rule: GrammarRule;
  /** Null when the subject names no type (G6). */
  kind: CommitKind | null;
  /** The contest or problem name as written (may be empty). */
  name: string;
  /** Between the first and the last `from` (a list or contest), if any. */
  via: string | null;
  /** After the last `from`, as written. */
  siteText: string | null;
  /** The site, normalized, or inferred from the name. */
  site: SiteMatch | null;
  /** The number of an ordinal contest (G4), else null. */
  ordinal: number | null;
}

const TYPE = String.raw`(virtual contest|contest|conest|questions|question)\b`;
const G1 = new RegExp(String.raw`^feat:\s*add\s+${TYPE}(.*)$`, "is");
const G2 = new RegExp(String.raw`^add:\s*${TYPE}(.*)$`, "is");
const ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];
const G4 = new RegExp(
  String.raw`^(?:feat:\s*)?((${ORDINALS.join("|")}|\d+º)\s+(?:real\s+)?contest)\s+from\s+(.+)$`,
  "is",
);
const G3 = /^(?:feat:\s*)?(?![a-z]+:)(.+?)\s+(questions?)\s+from\s+(.+)$/is;
const G6 = /^(?:feat:\s*add|add:)\s+(.+)$/is;
const G5 = new RegExp(String.raw`^(?:feat:\s*add|add:)\s+${TYPE}\s+(.+)$`, "is");
const STARTS_WITH_TYPE = new RegExp(String.raw`^${TYPE}`, "i");
const FROM = /(?:^|\s+)from\s+/i;

function toKind(word: string): CommitKind {
  const lower = word.toLowerCase();
  return lower === "conest" ? "contest" : (lower as CommitKind);
}

interface Parts {
  name: string;
  via: string | null;
  siteText: string | null;
}

/** Splits `name from via… from site` (no `from` → the whole text is the name). */
function splitFrom(text: string): Parts {
  const parts = text.trim().split(FROM);
  if (parts.length < 2) return { name: text.trim(), via: null, siteText: null };
  const middle = parts.slice(1, -1);
  return {
    name: (parts[0] ?? "").trim(),
    via: middle.length > 0 ? middle.join(" from ").trim() : null,
    siteText: (parts.at(-1) ?? "").trim(),
  };
}

function claim(
  rule: GrammarRule,
  kind: CommitKind | null,
  parts: Parts,
  ordinal: number | null = null,
): CommitClaim {
  const normalized = parts.siteText === null ? null : normalizeSite(parts.siteText);
  const inferred = normalized === null ? inferSite(parts.name) : null;
  const site = normalized ?? (inferred === null ? null : { site: inferred, detail: "" });
  return { rule, kind, ...parts, site, ordinal };
}

function ordinalNumber(text: string): number {
  const index = ORDINALS.indexOf(text.toLowerCase());
  return index >= 0 ? index + 1 : Number.parseInt(text, 10);
}

/** The claim of a commit subject, or null when it is outside the grammar. */
export function parseCommitSubject(subject: string): CommitClaim | null {
  const text = subject.trim();
  if (/^revert\b/i.test(text)) return null;

  for (const [rule, regex] of [
    ["G1", G1],
    ["G2", G2],
  ] as const) {
    const match = regex.exec(text);
    if (match === null) continue;
    const parts = splitFrom(match[2] ?? "");
    if (parts.siteText !== null) return claim(rule, toKind(match[1] ?? ""), parts);
  }

  const g4 = G4.exec(text);
  if (g4 !== null) {
    const parts = splitFrom(`${g4[1] ?? ""} from ${g4[3] ?? ""}`);
    return claim("G4", "contest", parts, ordinalNumber(g4[2] ?? ""));
  }

  const g3 = G3.exec(text);
  if (g3 !== null) {
    const rest = splitFrom(`from ${g3[3] ?? ""}`);
    return claim("G3", toKind(g3[2] ?? ""), { ...rest, name: (g3[1] ?? "").trim() });
  }

  const g6 = G6.exec(text);
  if (g6 !== null && !STARTS_WITH_TYPE.test(g6[1] ?? "")) {
    const parts = splitFrom(g6[1] ?? "");
    if (parts.siteText !== null) return claim("G6", null, parts);
  }

  const g5 = G5.exec(text);
  if (g5 !== null) {
    const parts = splitFrom(g5[2] ?? "");
    if (parts.siteText === null) return claim("G5", toKind(g5[1] ?? ""), parts);
  }

  return null;
}
