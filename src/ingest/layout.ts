// Folder layouts L1–L8 of ~/comp (docs/architecture/Inventário do comp.md, ADR-T17-1).

import { SITE_IDS, type SiteId } from "./sites.ts";

export type LayoutId = "L1" | "L2" | "L3" | "L4" | "L5" | "L6" | "L7" | "L8";

/** Parsed site, contest code and problem code for an L8 path. */
export interface SiteContestRef {
  site: SiteId;
  contest: string;
  problem: string;
}

export interface PathLayout {
  path: string;
  layout: LayoutId;
  /** The folder of one contest, question, list item or study. */
  unit: string;
  /** Problem letter or code in a contest, uppercase ("A", "C1", "INCMEX"), else null. */
  letter: string | null;
  /** Rank among the main-file shapes (0 is best), or null for an auxiliary file. */
  shape: number | null;
  /** Extension, lowercase. */
  ext: string;
  /** Present on L8 paths (`contest/<site>/<contest>/<problem>.<ext>`). */
  siteContest?: SiteContestRef;
}

/** Contest-like layouts; the others are question-like. */
export const CONTEST_LAYOUTS: ReadonlySet<LayoutId> = new Set(["L1", "L2", "L3", "L7", "L8"]);

/** The layout of a path, or null when it is outside every layout. */
export function classifyPath(path: string): PathLayout | null {
  const segments = path.split("/");
  const file = segments.at(-1) ?? "";
  const dot = file.lastIndexOf(".");
  // A file without an extension is never a main file: its stem is empty.
  const stem = dot === -1 ? "" : file.slice(0, dot);
  const ext = dot === -1 ? "" : file.slice(dot + 1).toLowerCase();
  const make = (
    layout: LayoutId,
    unitLength: number,
    letter: string | null,
    shape: number | null,
    siteContest?: SiteContestRef,
  ): PathLayout => ({
    path,
    layout,
    unit: segments.slice(0, unitLength).join("/"),
    letter: letter?.toUpperCase() ?? null,
    shape,
    ext,
    ...(siteContest === undefined ? {} : { siteContest }),
  });

  switch (segments[0]) {
    case "contest":
      return classifyContest(segments, stem, make);
    case "questions": {
      if (segments.length < 3) return null;
      const inner = [...segments.slice(2, -1), stem].join("/");
      const shape = QUESTION_SHAPES.indexOf(inner);
      return make("L4", 2, null, shape === -1 ? null : shape);
    }
    case "tem_que_saber":
      if (segments.length < 4) return null;
      return make("L5", 3, null, segments.length === 4 && stem === "main" ? 0 : null);
    case "dp_study":
      if (segments.length < 3) return null;
      return make("L6", 2, null, segments.length === 3 && stem === "main" ? 0 : null);
    case "gempro": {
      if (segments.length < 3) return null;
      const unitLength = segments.length - 1;
      if (LETTER.test(stem)) return make("L7", unitLength, stem, 0);
      return make("L7", unitLength, null, stem === "main" ? 0 : null);
    }
    default:
      return null;
  }
}

const LETTER = /^[a-z]\d?$/i;
const DIGITS = /^\d+$/;
const CONTEST_CODE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const PROBLEM_CODE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const SITE_ID_SET: ReadonlySet<string> = new Set(SITE_IDS);
const LETTER_ONLY_SITES: ReadonlySet<SiteId> = new Set(["cf", "atcoder"]);
/** Main-file shapes of a question folder, best first. */
const QUESTION_SHAPES = ["main", "a", "src/Main"];

type Make = (
  layout: LayoutId,
  unitLength: number,
  letter: string | null,
  shape: number | null,
  siteContest?: SiteContestRef,
) => PathLayout;

function classifyContest(segments: readonly string[], stem: string, make: Make): PathLayout | null {
  const [, first = "", second = ""] = segments;
  if (SITE_ID_SET.has(first) && CONTEST_CODE.test(second) && segments.length >= 4) {
    const site = first as SiteId;
    const inner = segments.slice(3);
    if (inner.length === 1) {
      const valid = LETTER_ONLY_SITES.has(site) ? LETTER.test(stem) : PROBLEM_CODE.test(stem);
      if (valid) {
        return make("L8", 3, stem, 0, { site, contest: second, problem: stem });
      }
    }
    return make("L8", 3, null, null);
  }
  let unitLength: number;
  if (DIGITS.test(first)) unitLength = 2;
  else if (DIGITS.test(second) && segments.length > 3) unitLength = 3;
  else unitLength = 2;
  if (segments.length <= unitLength) return null;
  const inner = segments.slice(unitLength);
  const layout: LayoutId =
    unitLength === 3 || !DIGITS.test(first) ? "L3" : inner.length === 1 ? "L1" : "L2";
  if (inner.length === 1) {
    return LETTER.test(stem)
      ? make(layout, unitLength, stem, 0)
      : make(layout, unitLength, null, null);
  }
  const folder = inner[0] ?? "";
  const folderLetter = LETTER.test(folder) ? folder : null;
  const shape = inner.length === 2 && folderLetter !== null && stem === "main" ? 0 : null;
  return make(layout, unitLength, folderLetter, shape);
}

interface Candidate {
  layout: PathLayout;
  shape: number;
}

/**
 * One main file per problem (unit and letter): the best shape, then the
 * first extension of `extOrder`, then the path. The rest are auxiliary.
 */
export function pickMains(
  layouts: readonly PathLayout[],
  extOrder: readonly string[],
): { mains: PathLayout[]; auxiliary: PathLayout[] } {
  const rank = (ext: string): number => {
    const index = extOrder.indexOf(ext);
    return index === -1 ? extOrder.length : index;
  };
  const better = (a: Candidate, b: Candidate): boolean =>
    a.shape !== b.shape
      ? a.shape < b.shape
      : rank(a.layout.ext) !== rank(b.layout.ext)
        ? rank(a.layout.ext) < rank(b.layout.ext)
        : a.layout.path < b.layout.path;
  const best = new Map<string, Candidate>();
  for (const layout of layouts) {
    if (layout.shape === null) continue;
    const candidate = { layout, shape: layout.shape };
    const key = `${layout.unit}\0${layout.letter ?? ""}`;
    const current = best.get(key);
    if (current === undefined || better(candidate, current)) best.set(key, candidate);
  }
  const winners = new Set([...best.values()].map((c) => c.layout));
  return {
    mains: layouts.filter((l) => winners.has(l)),
    auxiliary: layouts.filter((l) => !winners.has(l)),
  };
}
