import { z } from "zod";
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

export function atcoderApi(http: JudgeHttp): AtcoderApi {
  void http;
  throw new Error("todo");
}

/** Problem id → its home contest: the earliest contest that has it. */
export function homeContests(
  links: readonly AcContestProblem[],
  contests: readonly AcContest[],
): Map<string, { contestId: string; index: string }> {
  void links;
  void contests;
  throw new Error("todo");
}
