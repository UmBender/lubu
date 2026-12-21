import { z } from "zod";
import type { Env } from "../store/data-dir.ts";
import type { PeerBenchmarkSource } from "./benchmarks.ts";
import { HttpStatusError, type JudgeHttp } from "./http.ts";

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
  const token = env["LUBU_GEMPRO_TOKEN"];
  if (token) return { token };
  const user = env["LUBU_GEMPRO_USER"];
  const password = env["LUBU_GEMPRO_PASSWORD"];
  return user && password ? { user, password } : null;
}

/** Parses an answer, throwing the shape error (never the body). */
function parseAnswer<T>(body: string, schema: z.ZodType<T>, what: string): T {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new Error(`gempro: ${what} did not answer JSON`);
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error(`gempro: ${what}: unexpected answer: ${result.error.message}`);
  }
  return result.data;
}

const items = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });
const SubmissionPage = z.object({
  items: z.array(RawSubmission),
  nextCursor: z.string().nullish(),
});
const LoginAnswer = z.object({ token: z.string().min(1) });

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
  const get = async <T>(path: string, schema: z.ZodType<T>, what: string): Promise<T> =>
    parseAnswer(await http.getText(`${GEMPRO_API}${path}`), schema, what);
  const pick = (c: z.infer<typeof RawContest>): GpContest => ({
    slug: c.slug,
    title: c.title,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
  });
  return {
    contests: async () => (await get("/contests", items(RawContest), "contests")).items.map(pick),
    contest: async (slug) => {
      const c = await get(
        `/contests/${encodeURIComponent(slug)}`,
        RawContestDetail,
        `contest ${slug}`,
      );
      return { ...pick(c), problems: c.problems };
    },
    collections: async () =>
      (await get("/collections", items(RawCollection), "collections")).items.map((c) => ({
        slug: c.slug,
        title: c.title,
        problemSlugs: c.problemSlugs,
      })),
    problems: async () => {
      const out: GpProblem[] = [];
      for (let offset = 0; ; offset += GEMPRO_PAGE) {
        const page = await get(
          `/problems?limit=${GEMPRO_PAGE}&offset=${offset}`,
          items(RawProblem),
          "problems",
        );
        out.push(...page.items.map((p) => ({ slug: p.slug, title: p.title })));
        if (page.items.length < GEMPRO_PAGE) return out;
      }
    },
    login: async (credentials) => {
      if ("token" in credentials) return credentials.token;
      let body: string;
      try {
        body = await http.getText(`${GEMPRO_API}/auth/login`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ handleOrEmail: credentials.user, password: credentials.password }),
        });
      } catch (error) {
        // Only the status, and no cause: the request carried the password,
        // and a network error may describe the request (ADR-T05-1).
        const why = error instanceof HttpStatusError ? `HTTP ${error.status}` : "request failed";
        // eslint-disable-next-line preserve-caught-error
        throw new Error(`gempro: login refused (${why})`);
      }
      let answer: unknown = null;
      try {
        answer = JSON.parse(body);
      } catch {
        // Falls through to the error below.
      }
      const parsed = LoginAnswer.safeParse(answer);
      if (!parsed.success) throw new Error("gempro: login answered without a token");
      return parsed.data.token;
    },
    mySubmissions: async (token) => {
      const byId = new Map<string, GpSubmission>();
      let cursor: string | null = null;
      for (;;) {
        const query: string = cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`;
        const page = parseAnswer(
          await http.getText(`${GEMPRO_API}/me/submissions?limit=${GEMPRO_PAGE}${query}`, {
            headers: { authorization: `Bearer ${token}` },
          }),
          SubmissionPage,
          "submissions",
        );
        let fresh = 0;
        for (const s of page.items) {
          if (byId.has(s.id)) continue;
          fresh++;
          byId.set(s.id, {
            id: s.id,
            problemSlug: s.problemSlug,
            contestId: s.contestId ?? null,
            languageKey: s.languageKey,
            status: s.status,
            verdict: s.verdict ?? null,
            submittedAt: s.submittedAt,
            maxTimeMs: s.maxTimeMs ?? null,
            peakMemoryKb: s.peakMemoryKb ?? null,
          });
        }
        const next = page.nextCursor ?? null;
        if (next === null || next === "" || fresh === 0) break;
        cursor = next;
      }
      return [...byId.values()];
    },
  };
}

/** Gempro peer benchmark adapter (ADR-T30-1). */
export function gemproBenchmarkSource(): PeerBenchmarkSource {
  return {
    site: "gempro",
    fetchContestSamples() {
      return Promise.resolve({
        status: "unavailable",
        reason: "gempro has no public rated standings API",
      });
    },
  };
}
