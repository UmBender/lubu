import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import { problemFromText, type OpenContest } from "./capture-problem.ts";
import { canonicalSite } from "./commit-message.ts";
import { ProblemId } from "./config.ts";
import { slugify } from "./identity.ts";
import { inferSite } from "./sites.ts";

// `lubu contest start` and `lubu contest stop`: the participation I am doing,
// on any site (ADR-T06-1).

export type ContestMode = "live" | "virtual";

export interface ContestSpec {
  /** `<site>:<code>`; `local:<slug>` for a free name. */
  id: string;
  site: string;
  /** The code, or the free name starting with its site. */
  name: string;
  url: string | null;
}

export interface ContestAttempt {
  id: number;
  problemId: string;
  verdict: string;
}

/** How long a contest of unknown duration is taken to last. */
const DEFAULT_DURATION_S = 6 * 3600;

interface ContestUrl {
  site: string;
  /** Whether the hostname (lowercase, without `www.`) belongs to the site. */
  host: (host: string) => boolean;
  /** The pathname; its first group is the contest code. */
  path: RegExp;
  /** The code as the site writes it in the L8 layout (`lubu listen`). */
  normalize?: (code: string) => string;
}

/** First path segments of codechef.com that are pages, not contest codes. */
const CODECHEF_RESERVED = new Set([
  "problems",
  "practice",
  "contests",
  "users",
  "rankings",
  "ide",
  "courses",
  "learn",
  "roadmap",
  "submit",
  "status",
  "login",
  "signup",
]);

const exactHost =
  (known: string) =>
  (host: string): boolean =>
    host === known;

const CONTEST_URLS: readonly ContestUrl[] = [
  { site: "cf", host: exactHost("codeforces.com"), path: /^\/(?:contest|gym)\/(\d+)(?:\/|$)/ },
  {
    site: "atcoder",
    host: exactHost("atcoder.jp"),
    path: /^\/contests\/([A-Za-z0-9][\w-]*)(?:\/|$)/,
  },
  {
    site: "gempro",
    host: exactHost("judge.gempro.group"),
    path: /^\/contests\/([A-Za-z0-9][\w-]*)(?:\/|$)/,
  },
  {
    site: "codechef",
    host: exactHost("codechef.com"),
    path: /^\/([A-Za-z0-9][\w-]*)(?:\/problems\/[\w-]+)?\/?$/,
    normalize: (code) => code.toUpperCase(),
  },
  { site: "dmoj", host: exactHost("dmoj.ca"), path: /^\/contest\/([A-Za-z0-9][\w-]*)(?:\/|$)/ },
  { site: "vjudge", host: exactHost("vjudge.net"), path: /^\/contest\/(\d+)(?:\/|$)/ },
  { site: "qoj", host: exactHost("qoj.ac"), path: /^\/contest\/(\d+)(?:\/|$)/ },
  {
    site: "kattis",
    host: (host) => host === "kattis.com" || host.endsWith(".kattis.com"),
    path: /^\/contests\/([A-Za-z0-9][\w-]*)(?:\/|$)/,
  },
];

function byCode(site: string, code: string, url: string | null = null): ContestSpec {
  return { id: `${site}:${code}`, site, name: code, url };
}

function fromUrl(text: string): ContestSpec | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  for (const known of CONTEST_URLS) {
    if (!known.host(host)) continue;
    const code = known.path.exec(url.pathname)?.[1];
    if (code === undefined) continue;
    if (known.site === "codechef" && CODECHEF_RESERVED.has(code.toLowerCase())) continue;
    return byCode(known.site, known.normalize?.(code) ?? code, text);
  }
  return null;
}

/** The contest id a name gives by itself ("atcoder beginner contest 485"), or null. */
function exactIdOfName(name: string): string | null {
  if (inferSite(name) === null) return null;
  const probe: OpenContest = {
    participationId: 0,
    contestId: `local:${slugify(name)}`,
    name,
    mode: "live",
    startedAt: "",
  };
  const identity = problemFromText("a", {
    compPath: null,
    file: "a",
    readmeUrl: null,
    contest: probe,
    known: new Map(),
    previous: null,
  });
  return identity.contest?.id ?? null;
}

function fromName(text: string, site: string | undefined): ContestSpec | null {
  const prefix = site === undefined ? null : canonicalSite(site);
  const full =
    prefix === null || text.toLowerCase().startsWith(`${prefix} `) ? text : `${prefix} ${text}`;
  const slug = slugify(full);
  if (slug === "") return null;
  const exact = exactIdOfName(full);
  if (exact !== null) {
    return { id: exact, site: exact.slice(0, exact.indexOf(":")), name: full, url: null };
  }
  return { id: `local:${slug}`, site: "local", name: full, url: null };
}

/** The contest an id, a number, a URL or a free name means. */
export function parseContest(text: string, site?: string): ContestSpec {
  const clean = text.trim();
  let spec: ContestSpec | null = null;
  if (/^https?:\/\//i.test(clean)) {
    spec = fromUrl(clean);
  } else if (ProblemId.safeParse(clean).success) {
    const colon = clean.indexOf(":");
    spec = byCode(clean.slice(0, colon), clean.slice(colon + 1));
  } else if (/^\d+$/.test(clean) && (site === undefined || canonicalSite(site) === "codeforces")) {
    spec = byCode("cf", clean);
  } else if (clean !== "") {
    spec = fromName(clean, site);
  }
  if (spec === null) {
    throw new Error(`unknown contest "${text}": give <site>:<code>, a contest URL or its name`);
  }
  return spec;
}

export async function openContest(db: Kysely<Database>): Promise<OpenContest | null> {
  const row = await db
    .selectFrom("participation")
    .innerJoin("contest", "contest.id", "participation.contest_id")
    .select([
      "participation.id as participationId",
      "contest.id as contestId",
      "contest.name as name",
      "participation.mode as mode",
      "participation.captured_start_at as startedAt",
    ])
    .where("participation.captured_start_at", "is not", null)
    .where("participation.captured_end_at", "is", null)
    .executeTakeFirst();
  return row === undefined ? null : { ...row, startedAt: row.startedAt as string };
}

/** A participation of this contest and mode that is still running at `now`, or null. */
async function runningParticipation(
  db: Kysely<Database>,
  contestId: string,
  mode: ContestMode,
  now: number,
): Promise<number | null> {
  const rows = await db
    .selectFrom("participation")
    .innerJoin("contest", "contest.id", "participation.contest_id")
    .select(["participation.id", "participation.started_at", "contest.duration_s"])
    .where("participation.contest_id", "=", contestId)
    .where("participation.mode", "=", mode)
    .where("participation.started_at", "is not", null)
    .orderBy("participation.started_at", "desc")
    .execute();
  const running = rows.find((row) => {
    const start = Date.parse(row.started_at as string);
    return start <= now && now <= start + (row.duration_s ?? DEFAULT_DURATION_S) * 1000;
  });
  return running?.id ?? null;
}

export async function startContest(
  db: Kysely<Database>,
  spec: ContestSpec,
  mode: ContestMode,
  clock: Clock,
): Promise<{ contest: OpenContest; reopened: boolean }> {
  const open = await openContest(db);
  if (open !== null) {
    throw new Error(`contest ${open.contestId} is open: run lubu contest stop first`);
  }
  const now = isoNow(clock);
  await db
    .insertInto("contest")
    .values({
      id: spec.id,
      site: spec.site,
      name: spec.name,
      url: spec.url,
      metadata_source: "lubu",
      created_at: now,
      updated_at: now,
    })
    .onConflict((oc) => oc.doNothing())
    .execute();
  const running = await runningParticipation(db, spec.id, mode, clock.now());
  if (running === null) {
    await db
      .insertInto("participation")
      .values({
        contest_id: spec.id,
        mode,
        started_at: now,
        captured_start_at: now,
        source: "lubu",
        created_at: now,
      })
      .execute();
  } else {
    await db
      .updateTable("participation")
      .set({ captured_start_at: now, captured_end_at: null })
      .where("id", "=", running)
      .execute();
  }
  const contest = (await openContest(db)) as OpenContest;
  return { contest, reopened: running !== null };
}

export async function stopContest(
  db: Kysely<Database>,
  clock: Clock,
): Promise<{ contest: OpenContest; attempts: ContestAttempt[] }> {
  const contest = await openContest(db);
  if (contest === null) throw new Error("there is no open contest");
  await db
    .updateTable("participation")
    .set({ captured_end_at: isoNow(clock) })
    .where("id", "=", contest.participationId)
    .execute();
  const attempts = await db
    .selectFrom("attempt")
    .select(["id", "problem_id as problemId", "verdict"])
    .where("participation_id", "=", contest.participationId)
    .orderBy("id")
    .execute();
  return { contest, attempts };
}

/** Letter (uppercase) → problem id, for the problems of a contest in the database. */
export async function contestProblems(
  db: Kysely<Database>,
  contestId: string,
): Promise<Map<string, string>> {
  const rows = await db
    .selectFrom("problem")
    .select(["id", "idx"])
    .where("contest_id", "=", contestId)
    .where("idx", "is not", null)
    .orderBy("id")
    .execute();
  return new Map(rows.map((row) => [(row.idx as string).toUpperCase(), row.id]));
}
