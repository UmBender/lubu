import { z } from "zod";
import type { Env } from "../store/data-dir.ts";
import type { JudgeHttp } from "./http.ts";

// The Gempro Judge, through the JSON API behind its site (ADR-T05-1).
// Credentials come from the environment and never leave memory: no cache,
// no log, no error message carries them.

export const GEMPRO_API = "https://api.judge.gempro.group/api/v1";
export const GEMPRO_SITE_URL = "https://judge.gempro.group";

/** Problems per page of the catalog; a shorter page is the last one. */
export const GEMPRO_PAGE = 100;

export type GemproCredentials = { token: string } | { user: string; password: string };

export interface GpContest {
  slug: string;
  title: string;
  startsAt: string;
  endsAt: string;
}

export interface GpContestDetail extends GpContest {
  problems: { slug: string; title: string; label: string }[];
}

export interface GpCollection {
  slug: string;
  title: string;
  problemSlugs: string[];
}

export interface GpProblem {
  slug: string;
  title: string;
}

export interface GpSubmission {
  id: string;
  problemSlug: string;
  /** Set when the submission was made inside a contest. */
  contestId: string | null;
  languageKey: string;
  status: string;
  verdict: string | null;
  submittedAt: string;
  maxTimeMs: number | null;
  peakMemoryKb: number | null;
}

export const RawContest = z.object({
  slug: z.string(),
  title: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
});
export const RawContestDetail = RawContest.extend({
  problems: z.array(z.object({ slug: z.string(), title: z.string(), label: z.string() })),
});
export const RawCollection = z.object({
  slug: z.string(),
  title: z.string(),
  problemSlugs: z.array(z.string()),
});
export const RawProblem = z.object({ slug: z.string(), title: z.string() });
export const RawSubmission = z.object({
  id: z.string(),
  problemSlug: z.string(),
  contestId: z.string().nullish(),
  languageKey: z.string(),
  status: z.string(),
  verdict: z.string().nullish(),
  submittedAt: z.string(),
  maxTimeMs: z.number().int().nullish(),
  peakMemoryKb: z.number().int().nullish(),
});

/** `LUBU_GEMPRO_TOKEN`, else `LUBU_GEMPRO_USER` + `LUBU_GEMPRO_PASSWORD`, else none. */
export function gemproCredentials(env: Env): GemproCredentials | null {
  void env;
  throw new Error("todo");
}

export interface GemproApi {
  contests(): Promise<GpContest[]>;
  contest(slug: string): Promise<GpContestDetail>;
  collections(): Promise<GpCollection[]>;
  /** The whole catalog, paging by offset until a short page. */
  problems(): Promise<GpProblem[]>;
  /** A token: the given one, or one from logging in. */
  login(credentials: GemproCredentials): Promise<string>;
  /** Every submission of the logged-in user, paging by cursor. */
  mySubmissions(token: string): Promise<GpSubmission[]>;
}

export function gemproApi(http: JudgeHttp): GemproApi {
  void http;
  throw new Error("todo");
}
