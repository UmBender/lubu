import type { Kysely } from "kysely";
import { isoNow, type Clock } from "../core/clock.ts";
import { storeCode, type StoredCode } from "../store/code-store.ts";
import type { Env } from "../store/data-dir.ts";
import type { Database, TIME_PRECISIONS } from "../store/schema.ts";
import { parseCommitSubject } from "./commit-grammar.ts";
import {
  commitExclusion,
  findOverride,
  pathExclusion,
  type ImportRules,
  type Override,
} from "./config.ts";
import { originCommits, type CommitRecord } from "./git-log.ts";
import { readRepo, type RepoSnapshot } from "./git.ts";
import { readmeLink, resolveIdentity, type Identity } from "./identity.ts";
import { classifyPath, pickMains, type LayoutId, type PathLayout } from "./layout.ts";
import { solvedAtStamp, trailerClaims, trailerIdentity } from "./lubu-trailers.ts";
import { hasOutput } from "./output.ts";
import { ensureProblemRows } from "./problem-rows.ts";

// `lubu import comp`: one presumed-AC attempt per main solution of ~/comp
// (ADR-T01-1, ADR-T02-1, ADR-T02-2, ADR-T02-3).

/**
 * inserted: a new attempt; unchanged: already imported as is; moved: the
 * attempt of this path and code now points to another problem; present:
 * the same problem and code came from elsewhere (another path, `lubu commit`).
 */
export type SolutionStatus = "inserted" | "unchanged" | "moved" | "present";

export interface ImportedSolution {
  path: string;
  unit: string;
  /** The commit that first added the file. */
  commit: string;
  subject: string;
  /** Author date of that commit, ISO 8601 UTC (an upper bound). */
  date: string;
  layout: LayoutId;
  language: string;
  sha256: string;
  identity: Identity;
  /** The problem the attempt points to (the identity's, through aliases). */
  problemId: string;
  status: SolutionStatus;
}

export interface ExcludedFile {
  path: string;
  /** "root refs/", "dir atcoder", "file base.cpp", "commit <hash>", "auxiliary", "no-output", "no-layout" or "override". */
  rule: string;
  reason: string;
}

export interface ImportReport {
  repo: string;
  ref: string;
  head: string;
  solutions: ImportedSolution[];
  excluded: ExcludedFile[];
  /** Tracked files that are not source code. */
  nonSource: number;
  /** Provisional problems deleted because no attempt points to them anymore. */
  removedProvisional: number;
}

export interface ImportOptions {
  repo: string;
  ref: string;
  /** Environment of the git commands. */
  env: Env;
  rules: ImportRules;
  overrides: readonly Override[];
  db: Kysely<Database>;
  dataDir: string;
  clock: Clock;
}

interface Candidate {
  layout: PathLayout;
  hash: string;
  origin: CommitRecord;
  override: Override | null;
}

const AUXILIARY_REASON = "another file of the same problem is its solution (ADR-T01-1)";
const NO_OUTPUT_REASON = "writes nothing to the output, so it was never accepted (ADR-T02-3)";
const NO_LAYOUT_REASON = "outside every folder layout of the comp (ADR-T01-1)";

function extensionOf(path: string): string {
  const file = path.slice(path.lastIndexOf("/") + 1);
  const dot = file.lastIndexOf(".");
  return dot === -1 ? "" : file.slice(dot + 1).toLowerCase();
}

/** Splits the tree into candidate solutions and excluded files (steps 1–5). */
function selectCandidates(
  snapshot: RepoSnapshot,
  options: ImportOptions,
): {
  candidates: Candidate[];
  excluded: ExcludedFile[];
  nonSource: number;
  blobs: Map<string, Buffer>;
} {
  const { rules, overrides } = options;
  const languages = new Set(rules.languages.map((l) => l.ext));
  const origins = originCommits(snapshot.commits);
  const excluded: ExcludedFile[] = [];
  let nonSource = 0;
  const kept: Candidate[] = [];
  const entries = [...snapshot.tree].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
  for (const entry of entries) {
    const { path } = entry;
    if (!languages.has(extensionOf(path))) {
      nonSource++;
      continue;
    }
    const pathRule = pathExclusion(path, rules);
    if (pathRule !== null) {
      excluded.push({ path, rule: `${pathRule.kind} ${pathRule.value}`, reason: pathRule.reason });
      continue;
    }
    const override = findOverride(path, overrides);
    if (override?.ignore === true) {
      excluded.push({ path, rule: "override", reason: override.reason });
      continue;
    }
    const layout = classifyPath(path);
    if (layout === null) {
      excluded.push({ path, rule: "no-layout", reason: NO_LAYOUT_REASON });
      continue;
    }
    const origin = origins.get(path);
    if (origin === undefined) throw new Error(`no commit of ${options.ref} adds ${path}`);
    kept.push({ layout, hash: entry.hash, origin, override });
  }

  const blobs = snapshot.read([...new Set(kept.map((c) => c.hash))]);
  const candidates: Candidate[] = [];
  for (const candidate of kept) {
    const { path, ext } = candidate.layout;
    if (candidate.override === null) {
      const commitRule = commitExclusion(candidate.origin.hash, rules);
      if (commitRule !== null) {
        excluded.push({ path, rule: `commit ${commitRule.value}`, reason: commitRule.reason });
        continue;
      }
      const content = blobs.get(candidate.hash)?.toString("utf8") ?? "";
      if (!hasOutput(content, ext)) {
        excluded.push({ path, rule: "no-output", reason: NO_OUTPUT_REASON });
        continue;
      }
    }
    candidates.push(candidate);
  }
  return { candidates, excluded, nonSource, blobs };
}

/** The README.md next to the file, else in its unit. */
function readmePath(layout: PathLayout, treePaths: ReadonlySet<string>): string | null {
  const folder = layout.path.slice(0, layout.path.lastIndexOf("/"));
  for (const dir of [folder, layout.unit]) {
    const path = `${dir}/README.md`;
    if (treePaths.has(path)) return path;
  }
  return null;
}

interface Pending {
  candidate: Candidate;
  identity: Identity;
  language: string;
  stored: StoredCode;
  submittedAt: string;
  precision: (typeof TIME_PRECISIONS)[number];
}

/** Writes the problem, its lookup and the attempt of one solution. */
async function recordSolution(
  db: Kysely<Database>,
  item: Pending,
  now: string,
): Promise<{ problemId: string; status: SolutionStatus }> {
  const { candidate, identity, stored } = item;
  const problemId = await ensureProblemRows(db, identity, "comp", now);

  const sameCode = db
    .selectFrom("attempt")
    .select(["id", "problem_id"])
    .where("code_sha256", "=", stored.sha256);
  const presentElsewhere = async (): Promise<boolean> =>
    (await sameCode
      .where("problem_id", "=", problemId)
      .where((eb) =>
        eb.or([
          eb("origin", "in", ["comp", "commit"]),
          eb.and([eb("origin", "=", "submit"), eb("verdict", "=", "AC")]),
        ]),
      )
      .executeTakeFirst()) !== undefined;

  const own = await sameCode
    .where("origin", "=", "comp")
    .where("source_ref", "=", candidate.layout.path)
    .executeTakeFirst();
  if (own !== undefined) {
    if (own.problem_id === problemId) return { problemId, status: "unchanged" };
    if (await presentElsewhere()) return { problemId, status: "present" };
    await db
      .updateTable("attempt")
      .set({ problem_id: problemId, identity_confidence: identity.confidence })
      .where("id", "=", own.id)
      .execute();
    return { problemId, status: "moved" };
  }
  if (await presentElsewhere()) return { problemId, status: "present" };
  await db
    .insertInto("attempt")
    .values({
      problem_id: problemId,
      origin: "comp",
      verdict: "AC",
      verdict_presumed: 1,
      submitted_at: item.submittedAt,
      submitted_at_precision: item.precision,
      language: item.language,
      code_sha256: stored.sha256,
      code_path: stored.path,
      source_ref: candidate.layout.path,
      identity_confidence: identity.confidence,
      created_at: now,
    })
    .execute();
  return { problemId, status: "inserted" };
}

/** Deletes provisional comp problems nothing points to anymore; returns how many. */
async function removeOrphanProvisionals(db: Kysely<Database>): Promise<number> {
  const orphans = await db
    .selectFrom("problem as p")
    .select("p.id")
    .where("p.id", "like", "local:%")
    .where("p.metadata_source", "=", "comp")
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom("attempt")
            .select("p.id as ref")
            .whereRef("attempt.problem_id", "=", "p.id")
            .unionAll(
              eb
                .selectFrom("problem_label")
                .select("p.id as ref")
                .whereRef("problem_label.problem_id", "=", "p.id"),
            )
            .unionAll(
              eb
                .selectFrom("plan_item")
                .select("p.id as ref")
                .whereRef("plan_item.problem_id", "=", "p.id"),
            )
            .unionAll(
              eb
                .selectFrom("problem_recall")
                .select("p.id as ref")
                .whereRef("problem_recall.problem_id", "=", "p.id"),
            )
            .unionAll(
              eb
                .selectFrom("problem_alias")
                .select("p.id as ref")
                .whereRef("problem_alias.problem_id", "=", "p.id"),
            ),
        ),
      ),
    )
    .execute();
  const ids = orphans.map((o) => o.id);
  if (ids.length === 0) return 0;
  await db.deleteFrom("problem_lookup").where("problem_id", "in", ids).execute();
  await db.deleteFrom("problem").where("id", "in", ids).execute();
  return ids.length;
}

export async function importComp(options: ImportOptions): Promise<ImportReport> {
  const { repo, ref, env, rules, db, dataDir, clock } = options;
  const snapshot = readRepo(repo, ref, env);
  const { candidates, excluded, nonSource, blobs } = selectCandidates(snapshot, options);

  // Step 6: one main file per problem; a file overridden by its own path always is one.
  const forced = candidates.filter((c) => c.override !== null && c.override.path === c.layout.path);
  const free = candidates.filter((c) => !forced.includes(c));
  const byLayout = new Map(free.map((c) => [c.layout, c]));
  const picked = pickMains(
    free.map((c) => c.layout),
    rules.languages.map((l) => l.ext),
  );
  for (const layout of picked.auxiliary) {
    excluded.push({ path: layout.path, rule: "auxiliary", reason: AUXILIARY_REASON });
  }
  const mainSet = new Set([...forced, ...picked.mains.map((l) => byLayout.get(l))]);
  const mains = candidates.filter((c) => mainSet.has(c));

  const unitsByCommit = new Map<string, Set<string>>();
  for (const main of mains) {
    const units = unitsByCommit.get(main.origin.hash) ?? new Set<string>();
    units.add(main.layout.unit);
    unitsByCommit.set(main.origin.hash, units);
  }
  const treePaths = new Set(snapshot.tree.map((e) => e.path));
  const treeHashes = new Map(snapshot.tree.map((e) => [e.path, e.hash]));
  const readmes = mains.map((m) => readmePath(m.layout, treePaths));
  const readmeBlobs = snapshot.read([
    ...new Set(readmes.flatMap((p) => (p === null ? [] : [treeHashes.get(p) ?? ""]))),
  ]);
  const languageNames = new Map(rules.languages.map((l) => [l.ext, l.name]));

  const claims = trailerClaims(snapshot.commits, snapshot.messages);
  const pending: Pending[] = mains.map((candidate, i) => {
    const readme = readmes[i] ?? null;
    const readmeText = readme === null ? null : readmeBlobs.get(treeHashes.get(readme) ?? "");
    const readmeUrl =
      readmeText === undefined || readmeText === null
        ? null
        : readmeLink(readmeText.toString("utf8"));
    const { layout, origin, override } = candidate;
    // An override still wins; then what `lubu commit` wrote (ADR-T06-1).
    const claim = override === null ? claims.get(layout.path) : undefined;
    const identity =
      claim === undefined
        ? resolveIdentity({
            layout,
            claim: parseCommitSubject(origin.subject),
            mixed: (unitsByCommit.get(origin.hash)?.size ?? 0) > 1,
            readmeUrl,
            override,
          })
        : trailerIdentity(
            claim.plan,
            { id: claim.problemId, path: layout.path },
            layout,
            readmeUrl,
          );
    const content = blobs.get(candidate.hash) ?? Buffer.alloc(0);
    return {
      candidate,
      identity,
      language: languageNames.get(layout.ext) ?? layout.ext,
      stored: storeCode(dataDir, content, layout.ext),
      submittedAt:
        claim === undefined
          ? new Date(origin.authorDate).toISOString()
          : solvedAtStamp(
              claim.plan.solvedAt,
              claim.authorDate.slice(0, 10),
              Date.parse(claim.authorDate),
            ),
      precision: claim === undefined ? "upper-bound" : "day",
    };
  });

  const now = isoNow(clock);
  return db.transaction().execute(async (trx) => {
    const solutions: ImportedSolution[] = [];
    for (const item of pending) {
      const { problemId, status } = await recordSolution(trx, item, now);
      const { candidate, identity } = item;
      solutions.push({
        path: candidate.layout.path,
        unit: candidate.layout.unit,
        commit: candidate.origin.hash,
        subject: candidate.origin.subject,
        date: new Date(candidate.origin.authorDate).toISOString(),
        layout: candidate.layout.layout,
        language: item.language,
        sha256: item.stored.sha256,
        identity,
        problemId,
        status,
      });
    }
    const removedProvisional = await removeOrphanProvisionals(trx);
    return {
      repo,
      ref,
      head: snapshot.head,
      solutions,
      excluded: excluded.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
      nonSource,
      removedProvisional,
    };
  });
}
