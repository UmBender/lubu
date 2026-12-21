import { z } from "zod";
import type { PeerBenchmarkSource } from "./benchmarks.ts";
import type { JudgeHttp } from "./http.ts";

// The official Codeforces API (ADR-T04-1). Only the fields lubu uses are
// kept; zod strips the rest, so teammates' handles never leave this file
// except through `members`, which the sync reads only to find me.

export const CF_API = "https://codeforces.com/api";
export const CF_SITE_URL = "https://codeforces.com";

export const CfProblem = z.object({
  contestId: z.number().int().optional(),
  index: z.string(),
  name: z.string(),
  rating: z.number().int().optional(),
  tags: z.array(z.string()).default([]),
});
export type CfProblem = z.infer<typeof CfProblem>;

export const CfContest = z.object({
  id: z.number().int(),
  name: z.string(),
  startTimeSeconds: z.number().int().optional(),
  durationSeconds: z.number().int().optional(),
});
export type CfContest = z.infer<typeof CfContest>;

export const CfSubmission = z.object({
  id: z.number().int(),
  contestId: z.number().int().optional(),
  creationTimeSeconds: z.number().int(),
  problem: CfProblem,
  author: z.object({
    participantType: z.string(),
    members: z.array(z.object({ handle: z.string() })),
    startTimeSeconds: z.number().int().optional(),
  }),
  programmingLanguage: z.string(),
  verdict: z.string().optional(),
  passedTestCount: z.number().int(),
  timeConsumedMillis: z.number().int(),
  memoryConsumedBytes: z.number().int(),
});
export type CfSubmission = z.infer<typeof CfSubmission>;

export const CfRatingChange = z.object({
  contestId: z.number().int(),
  contestName: z.string(),
  rank: z.number().int(),
  ratingUpdateTimeSeconds: z.number().int(),
  oldRating: z.number().int(),
  newRating: z.number().int(),
});
export type CfRatingChange = z.infer<typeof CfRatingChange>;

/** The problem set with each problem's solve count, keyed `<contestId><index>`. */
export interface CfCatalog {
  problems: CfProblem[];
  solvedCounts: Map<string, number>;
}

export interface CodeforcesApi {
  problemset(): Promise<CfProblem[]>;
  catalog(): Promise<CfCatalog>;
  contests(gym: boolean): Promise<CfContest[]>;
  userStatus(handle: string): Promise<CfSubmission[]>;
  userRating(handle: string): Promise<CfRatingChange[]>;
}

const Envelope = z.discriminatedUnion("status", [
  z.object({ status: z.literal("OK"), result: z.unknown() }),
  z.object({ status: z.literal("FAILED"), comment: z.string().default("unknown error") }),
]);

const Problemset = z.object({
  problems: z.array(CfProblem),
  problemStatistics: z
    .array(
      z.object({
        contestId: z.number().int().optional(),
        index: z.string(),
        solvedCount: z.number().int(),
      }),
    )
    .default([]),
});

/** Parses an API answer, throwing the API's comment or the shape error. */
function parseAnswer<T>(body: string, schema: z.ZodType<T>, method: string): T {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new Error(`codeforces: ${method} did not answer JSON`);
  }
  const envelope = Envelope.safeParse(raw);
  if (!envelope.success) throw new Error(`codeforces: ${method}: unexpected answer`);
  if (envelope.data.status === "FAILED") throw new Error(`codeforces: ${envelope.data.comment}`);
  const result = schema.safeParse(envelope.data.result);
  if (!result.success) {
    throw new Error(`codeforces: ${method}: unexpected answer: ${result.error.message}`);
  }
  return result.data;
}

export function codeforcesApi(http: JudgeHttp): CodeforcesApi {
  const call = async <T>(method: string, query: string, schema: z.ZodType<T>): Promise<T> => {
    const body = await http.getText(`${CF_API}/${method}${query}`);
    return parseAnswer(body, schema, method);
  };
  const handle = (h: string) => `?handle=${encodeURIComponent(h)}`;
  return {
    problemset: async () => (await call("problemset.problems", "", Problemset)).problems,
    catalog: async () => {
      const answer = await call("problemset.problems", "", Problemset);
      const solvedCounts = new Map<string, number>();
      for (const stat of answer.problemStatistics) {
        if (stat.contestId !== undefined) {
          solvedCounts.set(`${stat.contestId}${stat.index}`, stat.solvedCount);
        }
      }
      return { problems: answer.problems, solvedCounts };
    },
    contests: (gym) => call("contest.list", `?gym=${String(gym)}`, z.array(CfContest)),
    userStatus: (h) => call("user.status", handle(h), z.array(CfSubmission)),
    userRating: (h) => call("user.rating", handle(h), z.array(CfRatingChange)),
  };
}

/** Peer benchmark adapter over Codeforces `contest.ratingChanges` + `contest.standings`. */
export function codeforcesBenchmarkSource(_http: JudgeHttp): PeerBenchmarkSource {
  return {
    site: "cf",
    fetchContestSamples() {
      return Promise.reject(new Error("todo"));
    },
  };
}
