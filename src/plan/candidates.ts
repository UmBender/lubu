import { clampRating, problemDifficulty } from "../skills/difficulty.ts";
import type { NodeSkill } from "../skills/model.ts";
import { problemOutcomes } from "../skills/outcomes.ts";
import {
  buildTagIndex,
  cfProblemUrl,
  compareCatalogEntries,
  csesProblemUrl,
  pickCatalogEntry,
  type CatalogEntry,
} from "../skills/recommend.ts";
import { mapTag } from "../taxonomy/taxonomy.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { RecallResult } from "../store/schema.ts";
import type { SlowSolve } from "./slow.ts";
import {
  REVIEW_INTERVALS_DAYS,
  TARGET_OFFSET,
  TARGET_TOLERANCE,
  UPSOLVE_RATING_HEADROOM,
  WEAK_TOPIC_MIN_EVIDENCE,
  WEAK_TOPIC_MIN_SIGMA,
  type NewProblemCandidate,
  type ReviewCandidate,
  type ReviewLastRecall,
  type UpsolveCandidate,
  type WeakTopicCandidate,
} from "./types.ts";

// Pure candidate generators for each plan item kind (ADR-T10-1).

const DAY_MS = 86_400_000;

export interface ParticipationFact {
  contestId: string;
  contestName: string;
  contestStartsAt: string | null;
  mode: string;
  startedAt: string | null;
}

export interface UpsolveInput {
  participations: readonly ParticipationFact[];
  cfCatalog: readonly CatalogEntry[];
  solvedProblems: ReadonlySet<string>;
  contestEstimate: number;
}

export interface CsesCatalogEntry {
  code: string;
  name: string | null;
  category: string | null;
  solvedCount: number | null;
}

export interface WeakTopicInput {
  nodes: readonly NodeSkill[];
  globalValue: number;
  taxonomy: Taxonomy;
  cfCatalog: readonly CatalogEntry[];
  csesCatalog: readonly CsesCatalogEntry[];
  csesRatings: ReadonlyMap<string, number>;
  attemptedProblems: ReadonlySet<string>;
  exclude?: ReadonlySet<string>;
}

export interface ReviewProblemFact {
  id: string;
  site: string;
  code: string;
  name: string | null;
  url: string | null;
  difficulty: number | null;
  difficultyScale: string | null;
}

export interface ReviewAttemptFact {
  id: number;
  problemId: string;
  verdict: string;
  submittedAt: string | null;
  precision: string | null;
}

export interface ReviewRecallFact {
  id: number;
  problemId: string;
  result: RecallResult;
  createdAt: string;
}

export interface ReviewInput {
  problems: readonly ReviewProblemFact[];
  attempts: readonly ReviewAttemptFact[];
  completedReviewAttemptIds: ReadonlySet<number>;
  recalls?: readonly ReviewRecallFact[];
  csesRatings: ReadonlyMap<string, number>;
  /** Latest agent estimate per problem id (ADR-T13-1). */
  agentEstimates: ReadonlyMap<string, number>;
  slowSolves: ReadonlyMap<string, SlowSolve>;
  practiceEstimate: number;
  nowMs: number;
}

export interface NewProblemInput {
  cfCatalog: readonly CatalogEntry[];
  taxonomy: Taxonomy;
  attemptedProblems: ReadonlySet<string>;
  practiceEstimate: number;
}

function parseIsoMs(date: string | null): number | null {
  if (date === null) return null;
  const ms = Date.parse(date);
  return Number.isNaN(ms) ? null : ms;
}

function roundTarget(raw: number): number {
  return clampRating(Math.round(raw / 100) * 100);
}

function contestNumber(contestId: string): number {
  return Number(contestId.replace(/^cf:/, ""));
}

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

interface ParticipatedContest {
  contestId: string;
  contestName: string;
  mode: "live" | "virtual";
  participatedAt: string | null;
  participatedMs: number;
}

export function upsolveCandidates(input: UpsolveInput): UpsolveCandidate[] {
  const contests = new Map<string, ParticipatedContest>();
  for (const p of input.participations) {
    if (!p.contestId.startsWith("cf:")) continue;
    if (p.mode !== "live" && p.mode !== "virtual") continue;
    const at = p.startedAt ?? p.contestStartsAt;
    const ms = parseIsoMs(at) ?? -Infinity;
    const prev = contests.get(p.contestId);
    if (prev === undefined || ms > prev.participatedMs) {
      contests.set(p.contestId, {
        contestId: p.contestId,
        contestName: p.contestName,
        mode: p.mode,
        participatedAt: at,
        participatedMs: ms,
      });
    }
  }
  const cap = input.contestEstimate + UPSOLVE_RATING_HEADROOM;
  const results: { candidate: UpsolveCandidate; participatedMs: number }[] = [];
  for (const entry of input.cfCatalog) {
    if (entry.rating === null || entry.contestId === null || entry.idx === null) continue;
    const contest = contests.get(entry.contestId);
    if (contest === undefined) continue;
    const problemId = `cf:${entry.code}`;
    if (input.solvedProblems.has(problemId)) continue;
    const rating = clampRating(entry.rating);
    if (rating > cap) continue;
    const url = cfProblemUrl(entry.contestId, entry.idx);
    results.push({
      candidate: {
        kind: "upsolve",
        problemId,
        nodeId: null,
        name: entry.name,
        url,
        contestId: entry.contestId,
        contestName: contest.contestName,
        idx: entry.idx,
        mode: contest.mode,
        participatedAt: contest.participatedAt,
        rating,
        contestEstimate: input.contestEstimate,
        seed: {
          id: problemId,
          site: "cf",
          code: entry.code,
          contestId: entry.contestId,
          idx: entry.idx,
          name: entry.name,
          url,
          rating,
          source: "codeforces",
        },
      },
      participatedMs: contest.participatedMs,
    });
  }
  results.sort((a, b) => {
    if (b.participatedMs !== a.participatedMs) return b.participatedMs - a.participatedMs;
    const c = contestNumber(b.candidate.contestId) - contestNumber(a.candidate.contestId);
    if (c !== 0) return c;
    const idx = compareAscii(a.candidate.idx, b.candidate.idx);
    if (idx !== 0) return idx;
    return compareAscii(a.candidate.problemId, b.candidate.problemId);
  });
  return results.map((r) => r.candidate);
}

function buildCsesIndex(
  catalog: readonly CsesCatalogEntry[],
  taxonomy: Taxonomy,
): Map<string, CsesCatalogEntry[]> {
  const index = new Map<string, CsesCatalogEntry[]>();
  for (const entry of catalog) {
    if (entry.category === null) continue;
    const nodes = new Set<string>();
    for (const mapped of mapTag(taxonomy, "cses", entry.category) ?? []) {
      let id: string | null = mapped;
      while (id !== null) {
        nodes.add(id);
        id = taxonomy.nodes.get(id)?.parent ?? null;
      }
    }
    for (const id of nodes) {
      const list = index.get(id);
      if (list === undefined) index.set(id, [entry]);
      else list.push(entry);
    }
  }
  return index;
}

export function weakTopicCandidates(input: WeakTopicInput): WeakTopicCandidate[] {
  const nodeById = new Map(input.nodes.map((n) => [n.nodeId, n]));
  const weakNodes: {
    node: NodeSkill;
    parentId: string | null;
    parentValue: number;
    gap: number;
    sigmaBelow: number;
  }[] = [];
  for (const node of input.nodes) {
    const meta = input.taxonomy.nodes.get(node.nodeId);
    if (meta?.dimension !== "subject") continue;
    if (node.evidence < WEAK_TOPIC_MIN_EVIDENCE || node.uncertainty <= 0) continue;
    const parentId = meta.parent;
    const parentValue =
      parentId === null ? input.globalValue : (nodeById.get(parentId)?.value ?? input.globalValue);
    const gap = parentValue - node.value;
    const sigmaBelow = gap / node.uncertainty;
    if (sigmaBelow < WEAK_TOPIC_MIN_SIGMA) continue;
    weakNodes.push({ node, parentId, parentValue, gap, sigmaBelow });
  }
  weakNodes.sort((a, b) => {
    if (b.sigmaBelow !== a.sigmaBelow) return b.sigmaBelow - a.sigmaBelow;
    if (b.gap !== a.gap) return b.gap - a.gap;
    return compareAscii(a.node.nodeId, b.node.nodeId);
  });

  const cfIndex = buildTagIndex(input.cfCatalog, input.taxonomy);
  const csesIndex = buildCsesIndex(input.csesCatalog, input.taxonomy);
  const taken = new Set<string>(input.exclude);
  const results: WeakTopicCandidate[] = [];

  for (const w of weakNodes) {
    const rawTarget = clampRating(w.node.value + TARGET_OFFSET);
    const target = roundTarget(rawTarget);
    const cfUnattempted = (cfIndex.get(w.node.nodeId) ?? []).filter(
      (e) => !input.attemptedProblems.has(`cf:${e.code}`),
    );
    const cfPick = pickCatalogEntry(cfUnattempted, target, rawTarget, TARGET_TOLERANCE, taken);
    if (
      cfPick !== null &&
      cfPick.rating !== null &&
      cfPick.contestId !== null &&
      cfPick.idx !== null
    ) {
      const id = `cf:${cfPick.code}`;
      const url = cfProblemUrl(cfPick.contestId, cfPick.idx);
      const rating = clampRating(cfPick.rating);
      taken.add(id);
      results.push({
        kind: "weak-topic",
        problemId: id,
        nodeId: w.node.nodeId,
        name: cfPick.name,
        url,
        source: "codeforces",
        rating,
        target,
        nodeValue: w.node.value,
        nodeUncertainty: w.node.uncertainty,
        evidence: w.node.evidence,
        parentId: w.parentId,
        parentValue: w.parentValue,
        sigmaBelow: w.sigmaBelow,
        seed: {
          id,
          site: "cf",
          code: cfPick.code,
          contestId: cfPick.contestId,
          idx: cfPick.idx,
          name: cfPick.name,
          url,
          rating,
          source: "codeforces",
        },
      });
      continue;
    }

    const csesUsable = (csesIndex.get(w.node.nodeId) ?? []).flatMap((c) => {
      const id = `cses:${c.code}`;
      const rating = input.csesRatings.get(c.code);
      if (
        rating === undefined ||
        input.attemptedProblems.has(id) ||
        taken.has(id) ||
        Math.abs(rating - target) > TARGET_TOLERANCE
      ) {
        return [];
      }
      return [{ entry: c, id, rating }];
    });
    csesUsable.sort((a, b) => {
      const dist = Math.abs(a.rating - rawTarget) - Math.abs(b.rating - rawTarget);
      if (dist !== 0) return dist;
      const solved = (b.entry.solvedCount ?? -1) - (a.entry.solvedCount ?? -1);
      if (solved !== 0) return solved;
      return compareAscii(a.id, b.id);
    });
    const csesPick = csesUsable[0];
    if (csesPick !== undefined) {
      const url = csesProblemUrl(csesPick.entry.code);
      taken.add(csesPick.id);
      results.push({
        kind: "weak-topic",
        problemId: csesPick.id,
        nodeId: w.node.nodeId,
        name: csesPick.entry.name,
        url,
        source: "cses",
        rating: csesPick.rating,
        target,
        nodeValue: w.node.value,
        nodeUncertainty: w.node.uncertainty,
        evidence: w.node.evidence,
        parentId: w.parentId,
        parentValue: w.parentValue,
        sigmaBelow: w.sigmaBelow,
        seed: {
          id: csesPick.id,
          site: "cses",
          code: csesPick.entry.code,
          contestId: null,
          idx: null,
          name: csesPick.entry.name,
          url,
          rating: null,
          source: "cses",
        },
      });
    }
  }
  return results;
}

type ReviewEvent =
  | { kind: "ac"; id: number; at: string; ms: number }
  | { kind: "recall"; id: number; at: string; ms: number; result: RecallResult };

function pushReviewEvent(map: Map<string, ReviewEvent[]>, problemId: string, event: ReviewEvent) {
  const list = map.get(problemId);
  if (list === undefined) map.set(problemId, [event]);
  else list.push(event);
}

export function reviewCandidates(input: ReviewInput): ReviewCandidate[] {
  const outcomes = problemOutcomes(
    input.attempts.map((a) => ({
      problemId: a.problemId,
      verdict: a.verdict,
      submittedAt: a.submittedAt,
      precision: a.precision,
    })),
  );
  const outcomeById = new Map(outcomes.map((o) => [o.problemId, o]));
  const eventsByProblem = new Map<string, ReviewEvent[]>();
  for (const a of input.attempts) {
    if (a.verdict !== "AC") continue;
    const ms = parseIsoMs(a.submittedAt);
    if (ms === null || a.submittedAt === null) continue;
    pushReviewEvent(eventsByProblem, a.problemId, {
      kind: "ac",
      id: a.id,
      at: a.submittedAt,
      ms,
    });
  }
  for (const recall of input.recalls ?? []) {
    const ms = parseIsoMs(recall.createdAt);
    if (ms === null) continue;
    pushReviewEvent(eventsByProblem, recall.problemId, {
      kind: "recall",
      id: recall.id,
      at: recall.createdAt,
      ms,
      result: recall.result,
    });
  }
  for (const list of eventsByProblem.values()) {
    list.sort((a, b) => {
      if (a.ms !== b.ms) return a.ms - b.ms;
      if (a.kind !== b.kind) return a.kind === "ac" ? -1 : 1;
      return a.id - b.id;
    });
  }

  const results: { candidate: ReviewCandidate; dueMs: number }[] = [];
  for (const problem of input.problems) {
    const difficulty = problemDifficulty(
      {
        site: problem.site,
        code: problem.code,
        difficulty: problem.difficulty,
        difficultyScale: problem.difficultyScale,
      },
      input.csesRatings,
      input.agentEstimates,
    );
    if (difficulty === null) continue;
    const outcome = outcomeById.get(problem.id);
    if (outcome === undefined || !outcome.solved || outcome.date === null) continue;
    const slow = input.slowSolves.get(problem.id) ?? null;
    if (outcome.failures === 0 && slow === null) continue;

    const firstAcMs = parseIsoMs(outcome.date);
    if (firstAcMs === null) continue;
    let anchorMs = firstAcMs;
    let anchorAt = outcome.date;
    let stage = 0;
    let lastRecall: ReviewLastRecall | null = null;

    for (const event of eventsByProblem.get(problem.id) ?? []) {
      if (event.kind === "ac") {
        if (event.ms <= anchorMs) continue;
        const interval = REVIEW_INTERVALS_DAYS[stage];
        if (interval === undefined) continue;
        if (
          input.completedReviewAttemptIds.has(event.id) ||
          event.ms >= anchorMs + interval * DAY_MS
        ) {
          stage++;
          anchorMs = event.ms;
          anchorAt = event.at;
        }
      } else {
        if (event.ms < firstAcMs) continue;
        if (event.result === "forgot") {
          stage = 0;
          anchorMs = event.ms;
          anchorAt = event.at;
          lastRecall = { result: "forgot", at: event.at };
        } else {
          if (REVIEW_INTERVALS_DAYS[stage] === undefined) continue;
          stage++;
          anchorMs = event.ms;
          anchorAt = event.at;
          lastRecall = { result: "remembered", at: event.at };
        }
      }
    }

    const intervalDays = REVIEW_INTERVALS_DAYS[stage];
    if (intervalDays === undefined) continue;
    const dueMs = anchorMs + intervalDays * DAY_MS;
    if (input.nowMs < dueMs) continue;

    results.push({
      candidate: {
        kind: "review",
        problemId: problem.id,
        nodeId: null,
        name: problem.name,
        url: problem.url,
        rating: difficulty.rating,
        practiceEstimate: input.practiceEstimate,
        failuresBeforeAc: outcome.failures,
        slow,
        stage,
        intervalDays,
        lastAcAt: anchorAt,
        lastRecall,
        dueAt: new Date(dueMs).toISOString(),
        seed: null,
      },
      dueMs,
    });
  }

  results.sort((a, b) => {
    if (b.dueMs !== a.dueMs) return b.dueMs - a.dueMs;
    return compareAscii(a.candidate.problemId, b.candidate.problemId);
  });
  return results.map((r) => r.candidate);
}

export function newProblemCandidates(input: NewProblemInput): NewProblemCandidate[] {
  const rawTarget = clampRating(input.practiceEstimate + TARGET_OFFSET);
  const target = roundTarget(rawTarget);
  const taxonomyOrder = new Map([...input.taxonomy.nodes.keys()].map((id, i) => [id, i]));

  const usable = input.cfCatalog.filter(
    (e) =>
      e.rating !== null &&
      e.contestId !== null &&
      e.idx !== null &&
      !input.attemptedProblems.has(`cf:${e.code}`) &&
      Math.abs(e.rating - target) <= TARGET_TOLERANCE,
  );
  usable.sort((a, b) => {
    const exact = (a.rating === target ? 0 : 1) - (b.rating === target ? 0 : 1);
    if (exact !== 0) return exact;
    const dist = Math.abs((a.rating ?? 0) - rawTarget) - Math.abs((b.rating ?? 0) - rawTarget);
    if (dist !== 0) return dist;
    return compareCatalogEntries(a, b);
  });

  return usable.map((entry) => {
    const direct: string[] = [];
    const mapped = new Set<string>();
    for (const tag of entry.tags) {
      for (const id of mapTag(input.taxonomy, "codeforces", tag) ?? []) {
        direct.push(id);
        let cur: string | null = id;
        while (cur !== null) {
          mapped.add(cur);
          cur = input.taxonomy.nodes.get(cur)?.parent ?? null;
        }
      }
    }
    direct.sort((a, b) => (taxonomyOrder.get(a) ?? 0) - (taxonomyOrder.get(b) ?? 0));
    const problemId = `cf:${entry.code}`;
    const rating = clampRating(entry.rating as number);
    const url = cfProblemUrl(entry.contestId as string, entry.idx as string);
    return {
      kind: "new-problem",
      problemId,
      nodeId: direct[0] ?? null,
      mappedNodes: [...mapped],
      name: entry.name,
      url,
      rating,
      target,
      practiceEstimate: input.practiceEstimate,
      seed: {
        id: problemId,
        site: "cf",
        code: entry.code,
        contestId: entry.contestId,
        idx: entry.idx,
        name: entry.name,
        url,
        rating,
        source: "codeforces",
      },
    };
  });
}
