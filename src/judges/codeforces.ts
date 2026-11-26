import { z } from "zod";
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

export interface CodeforcesApi {
  problemset(): Promise<CfProblem[]>;
  contests(gym: boolean): Promise<CfContest[]>;
  userStatus(handle: string): Promise<CfSubmission[]>;
  userRating(handle: string): Promise<CfRatingChange[]>;
}

export function codeforcesApi(http: JudgeHttp): CodeforcesApi {
  void http;
  throw new Error("todo");
}
