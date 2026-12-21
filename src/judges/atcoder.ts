import { z } from "zod";
import type { PeerBenchmarkSource } from "./benchmarks.ts";
import type { JudgeHttp } from "./http.ts";

// AtCoder Problems (kenkoooo), the unofficial AtCoder API (ADR-T04-1).

export const ATCODER_PROBLEMS_API = "https://kenkoooo.com/atcoder";
export const ATCODER_SITE_URL = "https://atcoder.jp";

/** The API returns at most this many submissions per call. */
export const SUBMISSIONS_PAGE = 500;

export interface AcProblem {
  id: string;
  /** The contest problems.json names: the latest reuse, not the home contest. */
  contestId: string;
  index: string;
  name: string;
}

export interface AcContest {
  id: string;
  title: string;
  startEpochSecond: number;
  durationSecond: number;
}

export interface AcContestProblem {
  contestId: string;
  problemId: string;
  index: string;
}

export interface AcSubmission {
  id: number;
  epochSecond: number;
  problemId: string;
  contestId: string;
  language: string;
  result: string;
  executionTime: number | null;
}

export const RawProblem = z.object({
  id: z.string(),
  contest_id: z.string(),
  problem_index: z.string(),
  name: z.string(),
});
export const RawModel = z.object({ difficulty: z.number().optional() }).loose();
export const RawContest = z.object({
  id: z.string(),
  title: z.string(),
  start_epoch_second: z.number().int(),
  duration_second: z.number().int(),
});
export const RawContestProblem = z.object({
  contest_id: z.string(),
  problem_id: z.string(),
  problem_index: z.string(),
});
export const RawSubmission = z.object({
  id: z.number().int(),
  epoch_second: z.number().int(),
  problem_id: z.string(),
  contest_id: z.string(),
  language: z.string(),
  result: z.string(),
  execution_time: z.number().int().nullable(),
});

export interface AtcoderApi {
  problems(): Promise<AcProblem[]>;
  /** Problem id → raw difficulty, for the problems that have one. */
  models(): Promise<Map<string, number>>;
  contests(): Promise<AcContest[]>;
  contestProblems(): Promise<AcContestProblem[]>;
  /** Every submission of the user, oldest first, paging until a short page. */
  submissions(user: string): Promise<AcSubmission[]>;
}

/** Parses a kenkoooo answer, throwing the shape error. */
function parseAnswer<T>(body: string, schema: z.ZodType<T>, what: string): T {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new Error(`atcoder: ${what} did not answer JSON`);
  }
  const result = schema.safeParse(raw);
  if (!result.success)
    throw new Error(`atcoder: ${what}: unexpected answer: ${result.error.message}`);
  return result.data;
}

export function atcoderApi(http: JudgeHttp): AtcoderApi {
  const resource = async <T>(file: string, schema: z.ZodType<T>): Promise<T> =>
    parseAnswer(await http.getText(`${ATCODER_PROBLEMS_API}/resources/${file}`), schema, file);
  return {
    problems: async () =>
      (await resource("problems.json", z.array(RawProblem))).map((p) => ({
        id: p.id,
        contestId: p.contest_id,
        index: p.problem_index,
        name: p.name,
      })),
    models: async () => {
      const raw = await resource("problem-models.json", z.record(z.string(), RawModel));
      const out = new Map<string, number>();
      for (const [id, model] of Object.entries(raw)) {
        if (model.difficulty !== undefined) out.set(id, model.difficulty);
      }
      return out;
    },
    contests: async () =>
      (await resource("contests.json", z.array(RawContest))).map((c) => ({
        id: c.id,
        title: c.title,
        startEpochSecond: c.start_epoch_second,
        durationSecond: c.duration_second,
      })),
    contestProblems: async () =>
      (await resource("contest-problem.json", z.array(RawContestProblem))).map((l) => ({
        contestId: l.contest_id,
        problemId: l.problem_id,
        index: l.problem_index,
      })),
    submissions: async (user) => {
      const byId = new Map<number, AcSubmission>();
      let from = 0;
      for (;;) {
        const url =
          `${ATCODER_PROBLEMS_API}/atcoder-api/v3/user/submissions` +
          `?user=${encodeURIComponent(user)}&from_second=${from}`;
        const page = parseAnswer(await http.getText(url), z.array(RawSubmission), "submissions");
        let fresh = 0;
        for (const s of page) {
          if (byId.has(s.id)) continue;
          fresh++;
          byId.set(s.id, {
            id: s.id,
            epochSecond: s.epoch_second,
            problemId: s.problem_id,
            contestId: s.contest_id,
            language: s.language,
            result: s.result,
            executionTime: s.execution_time,
          });
        }
        const last = page.at(-1);
        // A short page is the last one; a full page of repeats would loop forever.
        if (page.length < SUBMISSIONS_PAGE || last === undefined || fresh === 0) break;
        from = last.epoch_second;
      }
      return [...byId.values()].sort((a, b) => a.epochSecond - b.epochSecond || a.id - b.id);
    },
  };
}

/** Problem id → its home contest: the earliest contest that has it. */
export function homeContests(
  links: readonly AcContestProblem[],
  contests: readonly AcContest[],
): Map<string, { contestId: string; index: string }> {
  const start = new Map(contests.map((c) => [c.id, c.startEpochSecond]));
  const best = new Map<string, { contestId: string; index: string; start: number }>();
  for (const link of links) {
    const at = start.get(link.contestId);
    if (at === undefined) continue;
    const current = best.get(link.problemId);
    // Ties (same start) go to the contest whose id prefixes the problem id.
    const home = link.problemId.startsWith(`${link.contestId}_`);
    if (current === undefined || at < current.start || (at === current.start && home)) {
      best.set(link.problemId, { contestId: link.contestId, index: link.index, start: at });
    }
  }
  return new Map([...best].map(([id, b]) => [id, { contestId: b.contestId, index: b.index }]));
}

/** AtCoder peer benchmark adapter (ADR-T30-1). */
export function atcoderBenchmarkSource(): PeerBenchmarkSource {
  return {
    site: "atcoder",
    fetchContestSamples() {
      return Promise.resolve({
        status: "unavailable",
        reason: "atcoder has no public unauthenticated standings API with ratings",
      });
    },
  };
}
