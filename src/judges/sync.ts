import type { Insertable, Kysely, Transaction } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import { resolveProvisional } from "../ingest/resolve-provisional.ts";
import type { CatalogProblemTable, Database, LookupMethod } from "../store/schema.ts";
import { normalizeTag } from "../taxonomy/tags.ts";
import type { MappingSource, Taxonomy } from "../taxonomy/types.ts";
import {
  atcoderApi,
  atcoderBenchmarkSource,
  ATCODER_SITE_URL,
  homeContests,
  type AcContest,
  type AcProblem,
  type AcSubmission,
} from "./atcoder.ts";
import {
  computePeerBenchmarks,
  type BenchmarkConfigOverrides,
  type PeerBenchmarkSource,
} from "./benchmarks.ts";
import {
  CF_SITE_URL,
  codeforcesApi,
  codeforcesBenchmarkSource,
  type CfContest,
  type CfProblem,
  type CfRatingChange,
  type CfSubmission,
} from "./codeforces.ts";
import { csesApi, CSES_SITE_URL, type CsesCatalog, type CsesTask } from "./cses.ts";
import {
  gemproApi,
  gemproBenchmarkSource,
  GEMPRO_SITE_URL,
  type GemproCredentials,
  type GpCollection,
  type GpContestDetail,
  type GpProblem,
  type GpSubmission,
} from "./gempro.ts";
import type { JudgeHttp } from "./http.ts";
import { atcoderDifficulty, matchCfRound, normalizeName, sameTitle } from "./names.ts";
import {
  capturedParticipation,
  reconcileSubmissions,
  type ApiOrigin,
  type JudgeParticipation,
  type JudgeSubmission,
} from "./reconcile.ts";
import { atcoderVerdict, cfVerdict, gemproVerdict } from "./verdicts.ts";

// `lubu sync judges` (T04): judge metadata, provisional problems, my old
// submissions and judge tags, one transaction per source (ADR-T04-1,
// ADR-T04-2).

export const SOURCES = ["codeforces", "atcoder", "cses", "gempro"] as const;
export type SourceId = (typeof SOURCES)[number];

export interface Handles {
  codeforces?: string;
  atcoder?: string;
}

export interface SyncOptions {
  db: Kysely<Database>;
  http: JudgeHttp;
  clock: Clock;
  taxonomy: Taxonomy;
  handles: Handles;
  /** The gempro login (ADR-T05-1); null runs only its public part. */
  gempro?: GemproCredentials | null;
  /** Which sources to run, in this order (default: all). */
  sources?: readonly SourceId[];
  /** `capture_since` of config.yaml (ADR-T06-2). */
  captureSince?: string | null;
  /** Rating band widths and minimum sample size for contest peer benchmarks (ADR-T30-1). */
  benchmarkConfig?: BenchmarkConfigOverrides | undefined;
  /** Custom peer benchmark adapters by source id (defaults to CF/AtCoder/gempro adapters). */
  benchmarkSources?: Readonly<Partial<Record<SourceId, PeerBenchmarkSource>>>;
}

export interface SourceReport {
  source: SourceId;
  status: "ok" | "failed";
  error: string | null;
  warnings: string[];
  problemsUpdated: number;
  problemsCreated: number;
  attemptsAdded: number;
  /** Local attempts the judge completed for the first time; absent when none. */
  attemptsLinked?: number;
  participationsAdded: number;
  labelsWritten: number;
  unmappedTags: string[];
}

/** One provisional problem the sync tried to resolve. */
export interface Resolution {
  problemId: string;
  method: LookupMethod;
  /** The real problem, or null when it stayed provisional. */
  target: string | null;
  reason: string | null;
}

export interface PendingCount {
  site: string | null;
  method: LookupMethod;
  count: number;
}

export interface SiteLabels {
  site: string;
  problems: number;
  /** Problems with at least one label of any source. */
  labelled: number;
}

export interface BenchmarkReportEntry {
  contestId: string;
  site: string;
  status: "ok" | "skipped" | "unavailable";
  rowsWritten: number;
  reason: string | null;
}

export interface SyncReport {
  sources: SourceReport[];
  resolutions: Resolution[];
  /** Provisional problems still waiting after the sync, by site and method. */
  pending: PendingCount[];
  labels: SiteLabels[];
  /** Peer benchmark status per participated contest (ADR-T30-1). */
  benchmarks?: BenchmarkReportEntry[];
}

type Trx = Transaction<Database>;

interface ProblemMeta {
  id: string;
  site: string;
  code: string;
  contestId: string | null;
  idx: string | null;
  name: string | null;
  url: string | null;
  difficulty: number | null;
  difficultyScale: string | null;
  source: string;
}

interface ContestMeta {
  id: string;
  site: string;
  /** "contest" unless said otherwise; a gempro collection is a "list". */
  kind?: "contest" | "list";
  name: string;
  url: string | null;
  startsAt: string | null;
  durationS: number | null;
  source: string;
}

/** What one source run writes with, plus its counters. */
interface Writer {
  trx: Trx;
  now: string;
  captureSince: string | null;
  taxonomy: Taxonomy;
  report: SourceReport;
  resolutions: Resolution[];
  unmapped: Set<string>;
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

function emptyReport(source: SourceId): SourceReport {
  return {
    source,
    status: "ok",
    error: null,
    warnings: [],
    problemsUpdated: 0,
    problemsCreated: 0,
    attemptsAdded: 0,
    participationsAdded: 0,
    labelsWritten: 0,
    unmappedTags: [],
  };
}

// ---------------------------------------------------------------------------
// Writes shared by every source.

async function upsertContest(w: Writer, c: ContestMeta): Promise<void> {
  const fields = {
    kind: c.kind ?? "contest",
    name: c.name,
    url: c.url,
    starts_at: c.startsAt,
    duration_s: c.durationS !== null && c.durationS > 0 ? c.durationS : null,
    metadata_source: c.source,
  };
  const existing = await w.trx
    .selectFrom("contest")
    .select(["kind", "name", "url", "starts_at", "duration_s", "metadata_source"])
    .where("id", "=", c.id)
    .executeTakeFirst();
  if (existing === undefined) {
    await w.trx
      .insertInto("contest")
      .values({ id: c.id, site: c.site, ...fields, created_at: w.now, updated_at: w.now })
      .execute();
  } else if (!sameFields(existing, fields)) {
    await w.trx
      .updateTable("contest")
      .set({ ...fields, updated_at: w.now })
      .where("id", "=", c.id)
      .execute();
  }
}

function sameFields(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return Object.keys(b).every((k) => a[k] === b[k]);
}

/** Creates or refreshes a problem; the comp's summary is kept. */
async function upsertProblem(w: Writer, p: ProblemMeta): Promise<void> {
  const fields = {
    contest_id: p.contestId,
    idx: p.idx,
    name: p.name,
    url: p.url,
    difficulty: p.difficulty,
    difficulty_scale: p.difficulty === null ? null : p.difficultyScale,
    metadata_source: p.source,
  };
  const existing = await w.trx
    .selectFrom("problem")
    .select([
      "contest_id",
      "idx",
      "name",
      "url",
      "difficulty",
      "difficulty_scale",
      "metadata_source",
    ])
    .where("id", "=", p.id)
    .executeTakeFirst();
  if (existing === undefined) {
    await w.trx
      .insertInto("problem")
      .values({
        id: p.id,
        site: p.site,
        code: p.code,
        ...fields,
        summary: null,
        created_at: w.now,
        updated_at: w.now,
      })
      .execute();
    w.report.problemsCreated++;
  } else if (!sameFields(existing, fields)) {
    await w.trx
      .updateTable("problem")
      .set({ ...fields, updated_at: w.now })
      .where("id", "=", p.id)
      .execute();
    w.report.problemsUpdated++;
  }
}

/** The provisional problems of a site waiting for one of `methods`. */
function lookupsOf(trx: Trx, site: string, methods: readonly LookupMethod[]) {
  return trx
    .selectFrom("problem_lookup")
    .selectAll()
    .where("site", "=", site)
    .where("method", "in", methods)
    .orderBy("problem_id")
    .execute();
}

/** Resolves a provisional problem with what a judge says (ADR-T19a-1). */
function resolveFromJudge(
  w: Writer,
  localId: string,
  target: string,
  raiseToExact: boolean,
): Promise<void> {
  return resolveProvisional(w.trx, localId, target, {
    aliasSource: "sync-judges",
    raiseToExact,
    now: w.now,
  });
}

/** Replaces this source's judge-tag labels of a problem with `tags`. */
async function setJudgeLabels(
  w: Writer,
  source: MappingSource,
  problemId: string,
  tags: readonly string[],
): Promise<void> {
  await w.trx
    .deleteFrom("problem_label")
    .where("problem_id", "=", problemId)
    .where("source", "=", "judge-tag")
    .where("source_detail", "like", `${source}:%`)
    .execute();
  const tagsByNode = new Map<string, string[]>();
  for (const tag of tags) {
    const nodes = w.taxonomy.mappings[source].get(normalizeTag(tag));
    if (nodes === undefined) {
      w.unmapped.add(tag);
      continue;
    }
    for (const node of nodes) tagsByNode.set(node, [...(tagsByNode.get(node) ?? []), tag]);
  }
  for (const [node, from] of tagsByNode) {
    await w.trx
      .insertInto("problem_label")
      .values({
        problem_id: problemId,
        node_id: node,
        role: "secondary",
        confidence: 1,
        source: "judge-tag",
        source_detail: `${source}:${from.join(", ")}`,
        agent_run_id: null,
        taxonomy_version: w.taxonomy.version,
        created_at: w.now,
      })
      .execute();
    w.report.labelsWritten++;
  }
}

/** The ids of a site's problems in the database. */
async function problemIdsOf(trx: Trx, site: string): Promise<string[]> {
  const rows = await trx
    .selectFrom("problem")
    .select("id")
    .where("site", "=", site)
    .orderBy("id")
    .execute();
  return rows.map((r) => r.id);
}

/** My submissions of a judge: they complete my attempts or become new ones. */
async function writeSubmissions(
  w: Writer,
  origin: ApiOrigin,
  submissions: readonly JudgeSubmission[],
): Promise<void> {
  const result = await reconcileSubmissions(w.trx, submissions, {
    origin,
    captureSince: w.captureSince,
    now: w.now,
  });
  w.report.attemptsAdded += result.added;
  if (result.linked > 0) w.report.attemptsLinked = result.linked;
  w.report.warnings.push(...result.warnings);
}

/** Gives my `lubu contest start` participation the judge's id; returns it, if any. */
async function adoptCaptured(
  w: Writer,
  judged: JudgeParticipation,
  externalId: string,
): Promise<number | null> {
  const id = await capturedParticipation(w.trx, judged);
  if (id !== null) {
    await w.trx
      .updateTable("participation")
      .set({ external_id: externalId })
      .where("id", "=", id)
      .where("external_id", "is", null)
      .execute();
  }
  return id;
}

/** A unique match among `candidates`, preferring the ones I submitted to. */
function pickByName<T extends { id: string }>(
  name: string,
  candidates: readonly T[],
  mine: ReadonlySet<string>,
): { id: string; reason: null } | { id: null; reason: string } {
  let pool = candidates;
  if (pool.length > 1) {
    const submitted = pool.filter((c) => mine.has(c.id));
    if (submitted.length > 0) pool = submitted;
  }
  const [only] = pool;
  if (pool.length === 1 && only !== undefined) return { id: only.id, reason: null };
  if (pool.length === 0) return { id: null, reason: `no problem named "${name}"` };
  return { id: null, reason: `${pool.length} problems named "${name}"` };
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return out;
}

// ---------------------------------------------------------------------------
// Codeforces.

interface CfData {
  problems: CfProblem[];
  /** `<contestId><index>` → solve count, for the catalog (ADR-T09-1). */
  solvedCounts: Map<string, number>;
  contests: CfContest[];
  gyms: CfContest[];
  submissions: CfSubmission[];
  ratings: CfRatingChange[];
}

async function fetchCodeforces(o: SyncOptions, report: SourceReport): Promise<CfData> {
  const api = codeforcesApi(o.http);
  const { problems, solvedCounts } = await api.catalog();
  const contests = await api.contests(false);
  const gyms = await api.contests(true);
  const handle = o.handles.codeforces;
  if (handle === undefined) {
    report.warnings.push("no codeforces handle: my submissions were skipped");
    return { problems, solvedCounts, contests, gyms, submissions: [], ratings: [] };
  }
  const submissions = await api.userStatus(handle);
  const ratings = await api.userRating(handle);
  return { problems, solvedCounts, contests, gyms, submissions, ratings };
}

const isGym = (contestId: number) => contestId >= 100_000;

async function applyCodeforces(w: Writer, data: CfData): Promise<void> {
  await writeCatalog(
    w,
    data.problems.flatMap((p) => {
      if (p.contestId === undefined) return [];
      const code = `${p.contestId}${p.index}`;
      return [
        {
          site: "cf",
          code,
          contest_id: `cf:${p.contestId}`,
          idx: p.index,
          name: p.name,
          rating: p.rating ?? null,
          solved_count: data.solvedCounts.get(code) ?? null,
          category: null,
          tags_json: JSON.stringify(p.tags),
        },
      ];
    }),
  );
  const contestById = new Map([...data.contests, ...data.gyms].map((c) => [c.id, c]));
  const problemByCode = new Map<string, CfProblem & { contestId: number }>();
  for (const p of data.problems) {
    if (p.contestId !== undefined)
      problemByCode.set(`${p.contestId}${p.index}`, { ...p, contestId: p.contestId });
  }
  // A gym problem is only known from my submission.
  for (const s of data.submissions) {
    const c = s.problem.contestId;
    if (c !== undefined && !problemByCode.has(`${c}${s.problem.index}`)) {
      problemByCode.set(`${c}${s.problem.index}`, { ...s.problem, contestId: c });
    }
  }
  const warned = new Set<number>();
  const doneContests = new Set<number>();

  async function ensureContest(id: number): Promise<string> {
    const contestKey = `cf:${id}`;
    if (doneContests.has(id)) return contestKey;
    const kind = isGym(id) ? "gym" : "contest";
    const c = contestById.get(id);
    if (c === undefined && !warned.has(id)) {
      warned.add(id);
      w.report.warnings.push(
        isGym(id)
          ? `gym ${id} is not in the gym list: named by its id`
          : `contest ${id} is not in the contest list: named by its id`,
      );
    }
    await upsertContest(w, {
      id: contestKey,
      site: "cf",
      name: c?.name ?? `${isGym(id) ? "Gym" : "Contest"} ${id}`,
      url: `${CF_SITE_URL}/${kind}/${id}`,
      startsAt: c?.startTimeSeconds === undefined ? null : iso(c.startTimeSeconds),
      durationS: c?.durationSeconds ?? null,
      source: "codeforces",
    });
    doneContests.add(id);
    return contestKey;
  }

  const doneProblems = new Set<string>();
  async function ensureProblem(code: string): Promise<boolean> {
    if (doneProblems.has(code)) return true;
    const p = problemByCode.get(code);
    if (p === undefined) return false;
    const contestKey = await ensureContest(p.contestId);
    const kind = isGym(p.contestId) ? "gym" : "contest";
    await upsertProblem(w, {
      id: `cf:${code}`,
      site: "cf",
      code,
      contestId: contestKey,
      idx: p.index,
      name: p.name,
      url: `${CF_SITE_URL}/${kind}/${p.contestId}/problem/${p.index}`,
      difficulty: p.rating ?? null,
      difficultyScale: "cf-rating",
      source: "codeforces",
    });
    await setJudgeLabels(w, "codeforces", `cf:${code}`, p.tags);
    doneProblems.add(code);
    return true;
  }

  // 1. Provisional problems.
  const mine = new Set(
    data.submissions.flatMap((s) =>
      s.problem.contestId === undefined ? [] : [`${s.problem.contestId}${s.problem.index}`],
    ),
  );
  const byName = groupBy(
    [...problemByCode.keys()]
      .filter((code) => !isGym(problemByCode.get(code)?.contestId ?? 0))
      .map((code) => ({ id: code, name: normalizeName(problemByCode.get(code)?.name ?? "") })),
    (p) => p.name,
  );
  const regular = data.contests;
  for (const lookup of await lookupsOf(w.trx, "cf", ["cf-round", "problem-name"])) {
    const method = lookup.method as LookupMethod;
    let target: string | null = null;
    let reason: string | null = null;
    if (method === "cf-round") {
      const match = matchCfRound(
        { contestName: lookup.contest_name ?? "", division: lookup.division },
        regular,
      );
      const idx = lookup.idx?.toUpperCase() ?? null;
      if (match.contestId === null) reason = match.reason;
      else if (idx === null) reason = `no letter for contest ${match.contestId}`;
      else if (!problemByCode.has(`${match.contestId}${idx}`)) {
        reason = `no problem ${idx} in contest ${match.contestId}`;
      } else target = `${match.contestId}${idx}`;
    } else {
      const name = normalizeName(lookup.name ?? "");
      const pick = pickByName(lookup.name ?? "", byName.get(name) ?? [], mine);
      target = pick.id;
      reason = pick.reason;
    }
    if (target !== null) {
      await ensureProblem(target);
      await resolveFromJudge(w, lookup.problem_id, `cf:${target}`, method === "cf-round");
    }
    w.resolutions.push({
      problemId: lookup.problem_id,
      method,
      target: target === null ? null : `cf:${target}`,
      reason,
    });
  }

  // 2. Metadata and labels of the problems already in the database.
  for (const id of await problemIdsOf(w.trx, "cf")) await ensureProblem(id.slice(3));

  // 3. Participations: rated contests and the contests I took part in.
  const ratingByContest = new Map(data.ratings.map((r) => [r.contestId, r]));
  const participationIds = new Map<string, number>();
  async function participation(
    contestId: number,
    mode: "live" | "virtual",
    startedAt: string | null,
  ): Promise<number> {
    const key = `${contestId} ${mode} ${startedAt ?? ""}`;
    const cached = participationIds.get(key);
    if (cached !== undefined) return cached;
    const contestKey = await ensureContest(contestId);
    const rating = mode === "live" ? ratingByContest.get(contestId) : undefined;
    const fields = {
      rank: rating?.rank ?? null,
      rating_before: rating?.oldRating ?? null,
      rating_after: rating?.newRating ?? null,
    };
    let query = w.trx
      .selectFrom("participation")
      .select("id")
      .where("contest_id", "=", contestKey)
      .where("mode", "=", mode);
    query =
      startedAt === null
        ? query.where("started_at", "is", null)
        : query.where("started_at", "=", startedAt);
    const exact = (await query.executeTakeFirst())?.id;
    // The one I opened with `lubu contest start` keeps the start I recorded.
    const mine =
      startedAt === null
        ? null
        : await adoptCaptured(
            w,
            {
              contestId: contestKey,
              mode,
              startedAt,
              durationS: contestById.get(contestId)?.durationSeconds ?? null,
            },
            String(contestId),
          );
    const existing = exact ?? mine;
    let id: number;
    if (existing === null) {
      const inserted = await w.trx
        .insertInto("participation")
        .values({
          contest_id: contestKey,
          mode,
          started_at: startedAt,
          ...fields,
          score: null,
          penalty: null,
          source: "cf-api",
          external_id: String(contestId),
          created_at: w.now,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      id = inserted.id;
      w.report.participationsAdded++;
    } else {
      id = existing;
      if (rating !== undefined) {
        await w.trx.updateTable("participation").set(fields).where("id", "=", id).execute();
      }
    }
    participationIds.set(key, id);
    return id;
  }
  const liveStart = (contestId: number, fallback: number | undefined): string | null => {
    const start = contestById.get(contestId)?.startTimeSeconds ?? fallback;
    return start === undefined ? null : iso(start);
  };
  for (const r of data.ratings)
    await participation(r.contestId, "live", liveStart(r.contestId, undefined));

  // 4. Submissions.
  const submissions: JudgeSubmission[] = [];
  for (const s of [...data.submissions].sort((a, b) => a.id - b.id)) {
    const mapped = cfVerdict(s.verdict);
    const contestId = s.problem.contestId;
    if (mapped === null || contestId === undefined) continue;
    const code = `${contestId}${s.problem.index}`;
    await ensureProblem(code);
    const type = s.author.participantType;
    let participationId: number | null = null;
    if (type === "CONTESTANT" || type === "OUT_OF_COMPETITION") {
      participationId = await participation(
        contestId,
        "live",
        liveStart(contestId, s.author.startTimeSeconds),
      );
    } else if (type === "VIRTUAL") {
      const start = s.author.startTimeSeconds;
      participationId = await participation(
        contestId,
        "virtual",
        start === undefined ? null : iso(start),
      );
    }
    const failed =
      mapped.verdict === "AC" || mapped.verdict === "CE" ? null : s.passedTestCount + 1;
    submissions.push({
      problemId: `cf:${code}`,
      participationId,
      origin: "cf-api",
      mapped,
      submittedAt: iso(s.creationTimeSeconds),
      language: s.programmingLanguage,
      failedTest: failed,
      timeMs: s.timeConsumedMillis,
      memoryKb: Math.floor(s.memoryConsumedBytes / 1024),
      externalId: String(s.id),
    });
  }
  await writeSubmissions(w, "cf-api", submissions);
}

// ---------------------------------------------------------------------------
// AtCoder.

interface AcData {
  problems: AcProblem[];
  models: Map<string, number>;
  contests: AcContest[];
  home: Map<string, { contestId: string; index: string }>;
  submissions: AcSubmission[];
}

async function fetchAtcoder(o: SyncOptions, report: SourceReport): Promise<AcData> {
  const api = atcoderApi(o.http);
  const problems = await api.problems();
  const models = await api.models();
  const contests = await api.contests();
  const home = homeContests(await api.contestProblems(), contests);
  const user = o.handles.atcoder;
  if (user === undefined) {
    report.warnings.push("no atcoder handle: my submissions were skipped");
    return { problems, models, contests, home, submissions: [] };
  }
  return { problems, models, contests, home, submissions: await api.submissions(user) };
}

async function applyAtcoder(w: Writer, data: AcData): Promise<void> {
  const problemById = new Map(data.problems.map((p) => [p.id, p]));
  const contestById = new Map(data.contests.map((c) => [c.id, c]));
  const done = new Set<string>();

  async function ensureProblem(id: string, fallbackContest: string | null): Promise<void> {
    if (done.has(id)) return;
    const p = problemById.get(id);
    const home =
      data.home.get(id) ??
      (p === undefined ? undefined : { contestId: p.contestId, index: p.index });
    const contestId = home?.contestId ?? fallbackContest;
    const contest = contestId === null ? undefined : contestById.get(contestId);
    if (contest !== undefined) {
      await upsertContest(w, {
        id: `atcoder:${contest.id}`,
        site: "atcoder",
        name: contest.title,
        url: `${ATCODER_SITE_URL}/contests/${contest.id}`,
        startsAt: iso(contest.startEpochSecond),
        durationS: contest.durationSecond,
        source: "atcoder-problems",
      });
    }
    const raw = data.models.get(id);
    await upsertProblem(w, {
      id: `atcoder:${id}`,
      site: "atcoder",
      code: id,
      contestId: contest === undefined ? null : `atcoder:${contest.id}`,
      idx: home?.index ?? null,
      name: p?.name ?? null,
      url: contestId === null ? null : `${ATCODER_SITE_URL}/contests/${contestId}/tasks/${id}`,
      difficulty: raw === undefined ? null : atcoderDifficulty(raw),
      difficultyScale: "atcoder-difficulty",
      source: "atcoder-problems",
    });
    done.add(id);
  }

  // 1. Provisional problems.
  const mine = new Set(data.submissions.map((s) => s.problemId));
  const byName = groupBy(
    data.problems.map((p) => ({ id: p.id, name: normalizeName(p.name) })),
    (p) => p.name,
  );
  for (const lookup of await lookupsOf(w.trx, "atcoder", ["problem-name"])) {
    const pick = pickByName(
      lookup.name ?? "",
      byName.get(normalizeName(lookup.name ?? "")) ?? [],
      mine,
    );
    if (pick.id !== null) {
      await ensureProblem(pick.id, null);
      await resolveFromJudge(w, lookup.problem_id, `atcoder:${pick.id}`, false);
    }
    w.resolutions.push({
      problemId: lookup.problem_id,
      method: "problem-name",
      target: pick.id === null ? null : `atcoder:${pick.id}`,
      reason: pick.reason,
    });
  }

  // 2. Metadata of the problems already in the database.
  for (const id of await problemIdsOf(w.trx, "atcoder")) {
    const code = id.slice("atcoder:".length);
    if (problemById.has(code)) await ensureProblem(code, null);
  }

  // 3. Submissions.
  const submissions: JudgeSubmission[] = [];
  for (const s of data.submissions) {
    const mapped = atcoderVerdict(s.result);
    if (mapped === null) continue;
    await ensureProblem(s.problemId, s.contestId);
    submissions.push({
      problemId: `atcoder:${s.problemId}`,
      participationId: null,
      origin: "atcoder-api",
      mapped,
      submittedAt: iso(s.epochSecond),
      language: s.language,
      failedTest: null,
      timeMs: s.executionTime,
      memoryKb: null,
      externalId: String(s.id),
    });
  }
  await writeSubmissions(w, "atcoder-api", submissions);
}

// ---------------------------------------------------------------------------
// CSES.

async function applyCses(w: Writer, tasks: CsesTask[]): Promise<void> {
  const byCode = new Map(tasks.map((t) => [t.code, t]));
  const byName = groupBy(
    tasks.map((t) => ({ id: t.code, name: normalizeName(t.name) })),
    (t) => t.name,
  );
  const done = new Set<string>();
  async function ensureProblem(code: string): Promise<void> {
    const task = byCode.get(code);
    if (task === undefined || done.has(code)) return;
    await upsertProblem(w, {
      id: `cses:${code}`,
      site: "cses",
      code,
      contestId: null,
      idx: null,
      name: task.name,
      url: `${CSES_SITE_URL}/problemset/task/${code}`,
      difficulty: null,
      difficultyScale: null,
      source: "cses",
    });
    await setJudgeLabels(w, "cses", `cses:${code}`, [task.category]);
    done.add(code);
  }

  for (const lookup of await lookupsOf(w.trx, "cses", ["cses-name"])) {
    const pick = pickByName(
      lookup.name ?? "",
      byName.get(normalizeName(lookup.name ?? "")) ?? [],
      new Set(),
    );
    if (pick.id !== null) {
      await ensureProblem(pick.id);
      await resolveFromJudge(w, lookup.problem_id, `cses:${pick.id}`, false);
    }
    w.resolutions.push({
      problemId: lookup.problem_id,
      method: "cses-name",
      target: pick.id === null ? null : `cses:${pick.id}`,
      reason: pick.reason,
    });
  }
  for (const id of await problemIdsOf(w.trx, "cses")) await ensureProblem(id.slice("cses:".length));
}

// ---------------------------------------------------------------------------
// Catalog (migration 0004, ADR-T09-1): every public problem, tried or not.

type CatalogRow = Omit<Insertable<CatalogProblemTable>, "updated_at">;
/** Rows per statement, well under SQLite's limit of bound variables. */
const CATALOG_CHUNK = 500;

async function writeCatalog(w: Writer, rows: readonly CatalogRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += CATALOG_CHUNK) {
    const chunk = rows.slice(i, i + CATALOG_CHUNK).map((r) => ({ ...r, updated_at: w.now }));
    await w.trx
      .insertInto("catalog_problem")
      .values(chunk)
      .onConflict((oc) =>
        oc.columns(["site", "code"]).doUpdateSet((eb) => ({
          contest_id: eb.ref("excluded.contest_id"),
          idx: eb.ref("excluded.idx"),
          name: eb.ref("excluded.name"),
          rating: eb.ref("excluded.rating"),
          solved_count: eb.ref("excluded.solved_count"),
          category: eb.ref("excluded.category"),
          tags_json: eb.ref("excluded.tags_json"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
}

function csesCatalogRows(catalog: CsesCatalog): CatalogRow[] {
  return catalog.tasks.map((t) => ({
    site: "cses",
    code: t.code,
    contest_id: null,
    idx: null,
    name: t.name,
    rating: null,
    solved_count: catalog.solvers.get(t.code) ?? null,
    category: t.category,
    tags_json: "[]",
  }));
}

// ---------------------------------------------------------------------------
// Gempro (ADR-T05-1).

interface GpData {
  contests: GpContestDetail[];
  collections: GpCollection[];
  problems: GpProblem[];
  submissions: GpSubmission[];
}

async function fetchGempro(o: SyncOptions, report: SourceReport): Promise<GpData> {
  const api = gemproApi(o.http);
  const contests: GpContestDetail[] = [];
  for (const c of await api.contests()) contests.push(await api.contest(c.slug));
  const collections = await api.collections();
  const problems = await api.problems();
  if (o.gempro === undefined || o.gempro === null) {
    report.warnings.push("no gempro credentials: my submissions were skipped");
    return { contests, collections, problems, submissions: [] };
  }
  const token = await api.login(o.gempro);
  return { contests, collections, problems, submissions: await api.mySubmissions(token) };
}

/** The number at the end of a list item's slug ("tqs-bfs-09" → 9). */
function itemNumber(slug: string): number | null {
  const match = /-(\d+)$/.exec(slug);
  return match?.[1] === undefined ? null : Number(match[1]);
}

async function applyGempro(w: Writer, data: GpData): Promise<void> {
  const contestBySlug = new Map(data.contests.map((c) => [c.slug, c]));
  const listBySlug = new Map(data.collections.map((c) => [c.slug, c]));
  const titleOf = new Map(data.problems.map((p) => [p.slug, p.title]));
  // Where each problem lives: its contest and letter, else its list and item.
  const home = new Map<string, { parent: string; idx: string }>();
  for (const list of data.collections) {
    list.problemSlugs.forEach((slug, i) => {
      home.set(slug, { parent: list.slug, idx: String(itemNumber(slug) ?? i + 1) });
    });
  }
  for (const contest of data.contests) {
    for (const p of contest.problems) {
      home.set(p.slug, { parent: contest.slug, idx: p.label });
      if (!titleOf.has(p.slug)) titleOf.set(p.slug, p.title);
    }
  }

  const doneParents = new Set<string>();
  async function ensureParent(slug: string): Promise<void> {
    if (doneParents.has(slug)) return;
    const contest = contestBySlug.get(slug);
    const list = listBySlug.get(slug);
    if (contest !== undefined) {
      const start = Date.parse(contest.startsAt);
      await upsertContest(w, {
        id: `gempro:${slug}`,
        site: "gempro",
        name: contest.title,
        url: `${GEMPRO_SITE_URL}/contests/${slug}`,
        startsAt: new Date(start).toISOString(),
        durationS: Math.round((Date.parse(contest.endsAt) - start) / 1000),
        source: "gempro",
      });
    } else if (list !== undefined) {
      await upsertContest(w, {
        id: `gempro:${slug}`,
        site: "gempro",
        kind: "list",
        name: list.title,
        url: `${GEMPRO_SITE_URL}/collections/${slug}`,
        startsAt: null,
        durationS: null,
        source: "gempro",
      });
    }
    doneParents.add(slug);
  }

  const doneProblems = new Set<string>();
  async function ensureProblem(slug: string): Promise<void> {
    if (doneProblems.has(slug)) return;
    const where = home.get(slug);
    if (where !== undefined) await ensureParent(where.parent);
    await upsertProblem(w, {
      id: `gempro:${slug}`,
      site: "gempro",
      code: slug,
      contestId: where === undefined ? null : `gempro:${where.parent}`,
      idx: where?.idx ?? null,
      name: titleOf.get(slug) ?? null,
      url: `${GEMPRO_SITE_URL}/problems/${slug}`,
      difficulty: null,
      difficultyScale: null,
      source: "gempro",
    });
    doneProblems.add(slug);
  }

  // 1. Provisional problems: contest + letter, list + item, or title.
  const mine = new Set(data.submissions.map((s) => s.problemSlug));
  const byTitle = groupBy(
    [...titleOf].map(([slug, title]) => ({ id: slug, name: normalizeName(title) })),
    (p) => p.name,
  );
  for (const lookup of await lookupsOf(w.trx, "gempro", ["gempro"])) {
    let target: string | null = null;
    let reason: string | null = null;
    const parentName = lookup.contest_name;
    if (parentName !== null) {
      const contests = data.contests.filter((c) => sameTitle(parentName, c.title));
      const lists = data.collections.filter((c) => sameTitle(parentName, c.title));
      const idx = lookup.idx ?? "";
      const [contest] = contests;
      const [list] = lists;
      if (contests.length === 1 && contest !== undefined) {
        const found = contest.problems.find((p) => p.label.toUpperCase() === idx.toUpperCase());
        if (found === undefined) reason = `no problem ${idx} in ${contest.slug}`;
        else target = found.slug;
      } else if (contests.length === 0 && lists.length === 1 && list !== undefined) {
        const n = Number(idx);
        const found =
          list.problemSlugs.find((slug) => itemNumber(slug) === n) ??
          (Number.isInteger(n) && n >= 1 ? list.problemSlugs[n - 1] : undefined);
        if (found === undefined) reason = `no item ${idx} in ${list.slug}`;
        else target = found;
      } else if (contests.length + lists.length === 0) {
        reason = `no gempro contest or list matches "${parentName}"`;
      } else {
        reason = `${contests.length + lists.length} gempro contests or lists match "${parentName}"`;
      }
    } else {
      const name = lookup.name ?? "";
      const pick = pickByName(name, byTitle.get(normalizeName(name)) ?? [], mine);
      target = pick.id;
      reason = pick.reason;
    }
    if (target !== null) {
      await ensureProblem(target);
      await resolveFromJudge(w, lookup.problem_id, `gempro:${target}`, false);
    }
    w.resolutions.push({
      problemId: lookup.problem_id,
      method: "gempro",
      target: target === null ? null : `gempro:${target}`,
      reason,
    });
  }

  // 2. Metadata of the problems already in the database.
  for (const id of await problemIdsOf(w.trx, "gempro")) {
    const slug = id.slice("gempro:".length);
    if (titleOf.has(slug) || home.has(slug)) await ensureProblem(slug);
  }

  // 3. Submissions, linked to the live participation when inside the contest.
  const participations = new Map<string, number>();
  async function liveParticipation(contest: GpContestDetail): Promise<number> {
    const cached = participations.get(contest.slug);
    if (cached !== undefined) return cached;
    await ensureParent(contest.slug);
    const startedAt = new Date(Date.parse(contest.startsAt)).toISOString();
    const existing = await w.trx
      .selectFrom("participation")
      .select("id")
      .where("contest_id", "=", `gempro:${contest.slug}`)
      .where("mode", "=", "live")
      .where("started_at", "=", startedAt)
      .executeTakeFirst();
    let id =
      existing?.id ??
      (await adoptCaptured(
        w,
        {
          contestId: `gempro:${contest.slug}`,
          mode: "live",
          startedAt,
          durationS: Math.round((Date.parse(contest.endsAt) - Date.parse(startedAt)) / 1000),
        },
        contest.slug,
      ));
    if (id === null) {
      const inserted = await w.trx
        .insertInto("participation")
        .values({
          contest_id: `gempro:${contest.slug}`,
          mode: "live",
          started_at: startedAt,
          rank: null,
          score: null,
          penalty: null,
          rating_before: null,
          rating_after: null,
          source: "gempro",
          external_id: contest.slug,
          created_at: w.now,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      id = inserted.id;
      w.report.participationsAdded++;
    }
    participations.set(contest.slug, id);
    return id;
  }
  const ordered = [...data.submissions].sort(
    (a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt) || (a.id < b.id ? -1 : 1),
  );
  const submissions: JudgeSubmission[] = [];
  for (const s of ordered) {
    const mapped = gemproVerdict(s.status, s.verdict);
    if (mapped === null) continue;
    await ensureProblem(s.problemSlug);
    const at = Date.parse(s.submittedAt);
    const parent = home.get(s.problemSlug)?.parent;
    const contest = parent === undefined ? undefined : contestBySlug.get(parent);
    const inside =
      contest !== undefined &&
      Date.parse(contest.startsAt) <= at &&
      at < Date.parse(contest.endsAt);
    submissions.push({
      problemId: `gempro:${s.problemSlug}`,
      participationId: inside ? await liveParticipation(contest) : null,
      origin: "gempro",
      mapped,
      submittedAt: new Date(at).toISOString(),
      language: s.languageKey,
      failedTest: null,
      timeMs: s.maxTimeMs,
      memoryKb: s.peakMemoryKb,
      externalId: s.id,
    });
  }
  await writeSubmissions(w, "gempro", submissions);
}

// ---------------------------------------------------------------------------

async function runSource(
  source: SourceId,
  o: SyncOptions,
  report: SourceReport,
  resolutions: Resolution[],
): Promise<void> {
  const now = isoNow(o.clock);
  const unmapped = new Set<string>();
  // Everything is fetched before the transaction opens.
  let apply: (w: Writer) => Promise<void>;
  if (source === "codeforces") {
    const data = await fetchCodeforces(o, report);
    apply = (w) => applyCodeforces(w, data);
  } else if (source === "atcoder") {
    const data = await fetchAtcoder(o, report);
    apply = (w) => applyAtcoder(w, data);
  } else if (source === "cses") {
    const catalog = await csesApi(o.http).catalog();
    apply = async (w) => {
      await applyCses(w, catalog.tasks);
      await writeCatalog(w, csesCatalogRows(catalog));
    };
  } else {
    const data = await fetchGempro(o, report);
    apply = (w) => applyGempro(w, data);
  }
  await o.db.transaction().execute((trx) =>
    apply({
      trx,
      now,
      captureSince: o.captureSince ?? null,
      taxonomy: o.taxonomy,
      report,
      resolutions,
      unmapped,
    }),
  );
  report.unmappedTags = [...unmapped].sort();
}

// ---------------------------------------------------------------------------
// Peer benchmarks (T30, ADR-T30-1).

function defaultBenchmarkSource(source: SourceId, http: JudgeHttp): PeerBenchmarkSource | null {
  if (source === "codeforces") return codeforcesBenchmarkSource(http);
  if (source === "atcoder") return atcoderBenchmarkSource();
  if (source === "gempro") return gemproBenchmarkSource();
  return null;
}

interface RatedParticipation {
  startedAt: string | null;
  ratingBefore: number | null;
  ratingAfter: number | null;
}

function resolveUserRating(
  own: readonly RatedParticipation[],
  allRated: readonly RatedParticipation[],
  contestStartedAt: string | null,
): number | null {
  for (const p of own) {
    if (p.ratingBefore !== null && p.ratingBefore > 0) return p.ratingBefore;
  }
  for (const p of own) {
    if (p.ratingAfter !== null && p.ratingAfter > 0) return p.ratingAfter;
  }
  let prior: number | null = null;
  let fallback: number | null = null;
  for (const p of allRated) {
    const after = p.ratingAfter !== null && p.ratingAfter > 0 ? p.ratingAfter : null;
    const before = p.ratingBefore !== null && p.ratingBefore > 0 ? p.ratingBefore : null;
    const value = after ?? before;
    if (value === null) continue;
    fallback ??= before ?? after;
    if (contestStartedAt === null || p.startedAt === null || p.startedAt <= contestStartedAt) {
      prior = value;
    }
  }
  return prior ?? fallback;
}

async function syncPeerBenchmarks(
  source: SourceId,
  o: SyncOptions,
): Promise<BenchmarkReportEntry[]> {
  const adapter = o.benchmarkSources?.[source] ?? defaultBenchmarkSource(source, o.http);
  if (adapter === null) return [];

  const participations = await o.db
    .selectFrom("participation as p")
    .innerJoin("contest as c", "c.id", "p.contest_id")
    .select(["p.id", "p.contest_id", "p.started_at", "p.rating_before", "p.rating_after"])
    .where("c.site", "=", adapter.site)
    .where("p.mode", "in", ["live", "virtual"])
    .orderBy("p.started_at")
    .orderBy("p.id")
    .execute();

  if (participations.length === 0) return [];

  const allRated: RatedParticipation[] = participations.map((p) => ({
    startedAt: p.started_at,
    ratingBefore: p.rating_before,
    ratingAfter: p.rating_after,
  }));

  const byContest = new Map<
    string,
    { participationIds: number[]; rows: RatedParticipation[]; startedAt: string | null }
  >();
  for (const p of participations) {
    const entry = byContest.get(p.contest_id) ?? {
      participationIds: [],
      rows: [],
      startedAt: p.started_at,
    };
    entry.participationIds.push(p.id);
    entry.rows.push({
      startedAt: p.started_at,
      ratingBefore: p.rating_before,
      ratingAfter: p.rating_after,
    });
    if (entry.startedAt === null && p.started_at !== null) entry.startedAt = p.started_at;
    byContest.set(p.contest_id, entry);
  }

  const now = isoNow(o.clock);
  const results: BenchmarkReportEntry[] = [];
  const contestIds = [...byContest.keys()].sort();

  for (const contestId of contestIds) {
    const info = byContest.get(contestId) as {
      participationIds: number[];
      rows: RatedParticipation[];
      startedAt: string | null;
    };
    const [directProblems, attemptedProblems] = await Promise.all([
      o.db.selectFrom("problem").select("id").where("contest_id", "=", contestId).execute(),
      o.db
        .selectFrom("attempt")
        .select("problem_id")
        .where("participation_id", "in", info.participationIds)
        .execute(),
    ]);
    const problemIds = [
      ...new Set([
        ...directProblems.map((p) => p.id),
        ...attemptedProblems.map((a) => a.problem_id),
      ]),
    ].sort();
    if (problemIds.length === 0) continue;

    const prefix = `${adapter.site}:`;
    const contestCode = contestId.startsWith(prefix) ? contestId.slice(prefix.length) : contestId;
    const userRating = resolveUserRating(info.rows, allRated, info.startedAt);

    let fetched;
    try {
      fetched = await adapter.fetchContestSamples({
        contestId,
        site: adapter.site,
        contestCode,
        userRating,
      });
    } catch (error) {
      results.push({
        contestId,
        site: adapter.site,
        status: "unavailable",
        rowsWritten: 0,
        reason: (error as Error).message,
      });
      continue;
    }

    if (fetched.status === "unavailable") {
      results.push({
        contestId,
        site: adapter.site,
        status: "unavailable",
        rowsWritten: 0,
        reason: fetched.reason,
      });
      continue;
    }

    if (userRating === null) {
      results.push({
        contestId,
        site: adapter.site,
        status: "skipped",
        rowsWritten: 0,
        reason: "no user rating available to form peer bands",
      });
      continue;
    }

    const rowsToWrite = problemIds.flatMap((problemId) => {
      const samples = fetched.samplesByProblem.get(problemId);
      if (samples === undefined || samples.length === 0) return [];
      return computePeerBenchmarks(samples, userRating, o.benchmarkConfig).map((band) => ({
        problem_id: problemId,
        contest_id: contestId,
        band: band.band,
        median_minutes: band.medianMinutes,
        p25_minutes: band.p25Minutes,
        p75_minutes: band.p75Minutes,
        sample_size: band.sampleSize,
        rating_low: band.ratingLow,
        rating_high: band.ratingHigh,
        source: fetched.source,
        fetched_at: now,
      }));
    });

    await o.db.transaction().execute(async (trx) => {
      await trx
        .deleteFrom("contest_peer_benchmark")
        .where("contest_id", "=", contestId)
        .where("problem_id", "in", problemIds)
        .execute();
      if (rowsToWrite.length > 0) {
        await trx.insertInto("contest_peer_benchmark").values(rowsToWrite).execute();
      }
    });

    if (rowsToWrite.length === 0) {
      results.push({
        contestId,
        site: adapter.site,
        status: "skipped",
        rowsWritten: 0,
        reason: "insufficient samples in peer/higher rating bands",
      });
    } else {
      results.push({
        contestId,
        site: adapter.site,
        status: "ok",
        rowsWritten: rowsToWrite.length,
        reason: null,
      });
    }
  }

  return results;
}

export async function syncJudges(options: SyncOptions): Promise<SyncReport> {
  const sources: SourceReport[] = [];
  const resolutions: Resolution[] = [];
  const benchmarks: BenchmarkReportEntry[] = [];
  for (const source of options.sources ?? SOURCES) {
    const report = emptyReport(source);
    const mine: Resolution[] = [];
    try {
      await runSource(source, options, report, mine);
      resolutions.push(...mine);
      benchmarks.push(...(await syncPeerBenchmarks(source, options)));
    } catch (error) {
      // The transaction rolled back: nothing of this source was written.
      Object.assign(report, {
        ...emptyReport(source),
        warnings: report.warnings,
        status: "failed",
        error: (error as Error).message,
      });
    }
    sources.push(report);
  }

  const pending = await options.db
    .selectFrom("problem_lookup")
    .select(["site", "method", (eb) => eb.fn.countAll<number>().as("count")])
    .groupBy(["site", "method"])
    .orderBy("site")
    .orderBy("method")
    .execute();
  const labels = await options.db
    .selectFrom("problem as p")
    .select([
      "p.site",
      (eb) => eb.fn.countAll<number>().as("problems"),
      (eb) =>
        eb.fn
          .sum<number>(
            eb
              .case()
              .when(
                eb.exists(
                  eb
                    .selectFrom("problem_label as l")
                    .select("l.id")
                    .whereRef("l.problem_id", "=", "p.id"),
                ),
              )
              .then(1)
              .else(0)
              .end(),
          )
          .as("labelled"),
    ])
    .groupBy("p.site")
    .orderBy("p.site")
    .execute();

  return {
    sources,
    resolutions,
    pending: pending.map((p) => ({
      site: p.site,
      method: p.method as LookupMethod,
      count: Number(p.count),
    })),
    labels: labels.map((l) => ({
      site: l.site,
      problems: Number(l.problems),
      labelled: Number(l.labelled),
    })),
    benchmarks,
  };
}
