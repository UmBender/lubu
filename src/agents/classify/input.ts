import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql, type Kysely } from "kysely";
import type { Database } from "../../store/schema.ts";

// What the agent sees of a problem (ADR-T08-1): the code of the latest AC
// with code, or else the statement read at run time and never stored.

export const CODE_LIMIT_BYTES = 24 * 1024;

export type Tier = "simple" | "strong";

export interface Candidate {
  problemId: string;
  site: string;
  /** The judge's code of the problem (`2171A`, `abc363_c`, a slug). */
  problemCode: string;
  url: string | null;
  title: string | null;
  contestName: string | null;
  idx: string | null;
  /** Judge tags, as hints. */
  tags: string[];
  /** The latest AC attempt with code, cut at CODE_LIMIT_BYTES. */
  code: { text: string; language: string | null; truncated: boolean } | null;
}

export interface ProblemInput {
  problemId: string;
  site: string;
  title: string | null;
  contest: string | null;
  idx: string | null;
  tags: string[];
  language: string | null;
  code: string | null;
  statement: string | null;
}

export function truncateUtf8(text: string, maxBytes: number): { text: string; truncated: boolean } {
  if (Buffer.byteLength(text) <= maxBytes) return { text, truncated: false };
  let bytes = 0;
  let out = "";
  for (const ch of text) {
    const size = Buffer.byteLength(ch);
    if (bytes + size > maxBytes) break;
    bytes += size;
    out += ch;
  }
  return { text: out, truncated: true };
}

/** "codeforces:math, number theory" → ["math", "number theory"]. */
function tagsOf(detail: string | null): string[] {
  if (detail === null) return [];
  const colon = detail.indexOf(":");
  return detail
    .slice(colon + 1)
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t !== "");
}

/** Every problem of the database (or of `only` sites), by id. */
export async function loadCandidates(
  db: Kysely<Database>,
  dataDir: string,
  options: { only?: readonly string[] },
): Promise<Candidate[]> {
  let query = db
    .selectFrom("problem as p")
    .leftJoin("contest as c", "c.id", "p.contest_id")
    .select(["p.id", "p.site", "p.code", "p.url", "p.name", "p.idx", "c.name as contest"])
    .orderBy("p.id");
  if (options.only !== undefined) query = query.where("p.site", "in", [...options.only]);
  const problems = await query.execute();
  if (problems.length === 0) return [];

  const labels = await db
    .selectFrom("problem_label")
    .select(["problem_id", "source_detail"])
    .where("source", "=", "judge-tag")
    .execute();
  const tags = new Map<string, Set<string>>();
  for (const l of labels) {
    const set = tags.get(l.problem_id) ?? new Set<string>();
    for (const t of tagsOf(l.source_detail)) set.add(t);
    tags.set(l.problem_id, set);
  }

  // The latest AC with code of each problem: by date (unknown dates last), then by id.
  const acs = await db
    .selectFrom("attempt")
    .select(["problem_id", "code_path", "language"])
    .where("verdict", "=", "AC")
    .where("code_path", "is not", null)
    .orderBy(sql`submitted_at is null`)
    .orderBy("submitted_at", "desc")
    .orderBy("id", "desc")
    .execute();
  const latest = new Map<string, { path: string; language: string | null }>();
  for (const a of acs) {
    if (a.code_path !== null && !latest.has(a.problem_id)) {
      latest.set(a.problem_id, { path: a.code_path, language: a.language });
    }
  }

  return problems.map((p) => {
    const ac = latest.get(p.id);
    const code =
      ac === undefined
        ? null
        : {
            ...truncateUtf8(readFileSync(join(dataDir, ac.path), "utf8"), CODE_LIMIT_BYTES),
            language: ac.language,
          };
    return {
      problemId: p.id,
      site: p.site,
      problemCode: p.code,
      url: p.url,
      title: p.name,
      contestName: p.contest,
      idx: p.idx,
      tags: [...(tags.get(p.id) ?? [])].sort(),
      code,
    };
  });
}

/** Simple when there is AC code, strong when only the statement can tell. */
export function tierOf(candidate: Candidate): Tier {
  return candidate.code === null ? "strong" : "simple";
}

export function toInput(candidate: Candidate, statement: string | null): ProblemInput {
  return {
    problemId: candidate.problemId,
    site: candidate.site,
    title: candidate.title,
    contest: candidate.contestName,
    idx: candidate.idx,
    tags: candidate.tags,
    language: candidate.code?.language ?? null,
    code: candidate.code?.text ?? null,
    statement,
  };
}

/**
 * The cache key of an input: everything but the statement (read fresh each
 * time and never stored), with the tags in a fixed order.
 */
export function inputHash(input: ProblemInput): string {
  const key = [
    input.problemId,
    input.site,
    input.title,
    input.contest,
    input.idx,
    [...input.tags].sort(),
    input.language,
    input.code,
  ];
  return createHash("sha256").update(JSON.stringify(key)).digest("hex");
}
