import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Kysely } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createCompFixture,
  hermeticGitEnv,
  MASS_COMMIT_SUBJECT,
} from "../../tests/fixtures/comp-repo.ts";
import { fixtureHttp, fixtureJson, type FixtureHttp } from "../../tests/fixtures/judges.ts";
import { fixedClock } from "../core/clock.ts";
import { importComp } from "../ingest/comp-import.ts";
import { loadImportRules, type ImportRules } from "../ingest/config.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database, LookupMethod } from "../store/schema.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { normalizeTag } from "../taxonomy/tags.ts";
import type { GemproCredentials } from "./gempro.ts";
import { syncJudges, type SourceId, type SyncReport } from "./sync.ts";

const NOW = Date.UTC(2026, 10, 26, 12);
const STAMP = new Date(NOW).toISOString();
const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const TAXONOMY = loadTaxonomy();
const OWNER = { codeforces: "lubu-owner", atcoder: "lubu-owner" };
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const TOKEN: GemproCredentials = { token: "fixture-token" };

const dbs: Kysely<Database>[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function freshDb(): Promise<Kysely<Database>> {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);
  return db;
}

function sync(
  db: Kysely<Database>,
  options: {
    http?: FixtureHttp;
    sources?: SourceId[];
    handles?: typeof OWNER | object;
    gempro?: GemproCredentials | null;
  } = {},
): Promise<SyncReport> {
  return syncJudges({
    db,
    http: options.http ?? fixtureHttp(),
    clock: fixedClock(NOW),
    taxonomy: TAXONOMY,
    handles: options.handles ?? OWNER,
    gempro: options.gempro ?? null,
    ...(options.sources === undefined ? {} : { sources: options.sources }),
  });
}

async function seedProblem(
  db: Kysely<Database>,
  id: string,
  fields: { contest_id?: string; idx?: string; name?: string } = {},
): Promise<void> {
  const [site = "", code = ""] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
  await db
    .insertInto("problem")
    .values({
      id,
      site,
      code,
      contest_id: fields.contest_id ?? null,
      idx: fields.idx ?? null,
      name: fields.name ?? null,
      metadata_source: "comp",
      created_at: STAMP,
      updated_at: STAMP,
    })
    .execute();
}

async function seedProvisional(
  db: Kysely<Database>,
  id: string,
  lookup: {
    site: string | null;
    method: LookupMethod;
    contestName?: string;
    division?: string;
    idx?: string;
    name?: string;
  },
  attempt: { sha?: string; confidence?: "heuristic" | "unknown" } = {},
): Promise<void> {
  await seedProblem(db, id, {
    ...(lookup.idx === undefined ? {} : { idx: lookup.idx }),
    ...(lookup.name === undefined ? {} : { name: lookup.name }),
  });
  await db
    .insertInto("problem_lookup")
    .values({
      problem_id: id,
      source: "comp",
      site: lookup.site,
      method: lookup.method,
      contest_name: lookup.contestName ?? null,
      division: lookup.division ?? null,
      idx: lookup.idx ?? null,
      name: lookup.name ?? null,
      created_at: STAMP,
    })
    .execute();
  await seedCompAttempt(db, id, attempt.sha ?? SHA_A, attempt.confidence ?? "heuristic");
}

async function seedCompAttempt(
  db: Kysely<Database>,
  problemId: string,
  sha: string,
  confidence: "exact" | "heuristic" | "unknown",
): Promise<void> {
  await db
    .insertInto("attempt")
    .values({
      problem_id: problemId,
      origin: "comp",
      verdict: "AC",
      verdict_presumed: 1,
      code_sha256: sha,
      code_path: `code/${sha.slice(0, 2)}/${sha}.cpp`,
      identity_confidence: confidence,
      created_at: STAMP,
    })
    .execute();
}

const problem = (db: Kysely<Database>, id: string) =>
  db.selectFrom("problem").selectAll().where("id", "=", id).executeTakeFirst();
const attemptsOf = (db: Kysely<Database>, id: string) =>
  db.selectFrom("attempt").selectAll().where("problem_id", "=", id).orderBy("id").execute();
const count = async (db: Kysely<Database>, table: keyof Database) =>
  Number(
    (
      await db
        .selectFrom(table)
        .select((eb) => eb.fn.countAll().as("n"))
        .executeTakeFirstOrThrow()
    ).n,
  );

function nodesFor(source: "codeforces" | "cses", tag: string): readonly string[] {
  return TAXONOMY.mappings[source].get(normalizeTag(tag)) ?? [];
}

describe("judge sync metadata", () => {
  it("sync fills name, url and difficulty of known problems", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    await seedProblem(db, "atcoder:abc363_c", { idx: "C" });
    await seedProblem(db, "cses:1068");

    // Act
    const report = await sync(db);

    // Assert
    expect(await problem(db, "cf:2171A")).toMatchObject({
      contest_id: "cf:2171",
      idx: "A",
      name: "Shizuku Hoshikawa and Farm Legs",
      difficulty: 800,
      difficulty_scale: "cf-rating",
      metadata_source: "codeforces",
      updated_at: STAMP,
    });
    expect((await problem(db, "cf:2171A"))?.url?.endsWith("/contest/2171/problem/A")).toBe(true);
    expect(await problem(db, "atcoder:abc363_c")).toMatchObject({
      contest_id: "atcoder:abc363",
      idx: "C",
      name: "Avoid K Palindrome 2",
      difficulty: 602,
      difficulty_scale: "atcoder-difficulty",
      metadata_source: "atcoder-problems",
    });
    expect(
      (await problem(db, "atcoder:abc363_c"))?.url?.endsWith("/contests/abc363/tasks/abc363_c"),
    ).toBe(true);
    expect(await problem(db, "cses:1068")).toMatchObject({
      name: "Weird Algorithm",
      difficulty: null,
      metadata_source: "cses",
    });
    expect((await problem(db, "cses:1068"))?.url?.endsWith("/problemset/task/1068")).toBe(true);
    expect(report.sources.map((s) => [s.source, s.status])).toEqual([
      ["codeforces", "ok"],
      ["atcoder", "ok"],
      ["cses", "ok"],
      ["gempro", "ok"],
    ]);
  });

  it("sync creates the contests of known problems", async () => {
    // Arrange
    const db = await freshDb();
    await db
      .insertInto("contest")
      .values({
        id: "atcoder:abc363",
        site: "atcoder",
        name: "atcoder beginner contest 363",
        metadata_source: "comp",
        created_at: STAMP,
        updated_at: STAMP,
      })
      .execute();
    await seedProblem(db, "cf:2171A");
    await seedProblem(db, "atcoder:abc363_a", { contest_id: "atcoder:abc363", idx: "A" });

    // Act
    await sync(db, { sources: ["codeforces", "atcoder"], handles: {} });

    // Assert
    const contests = await db.selectFrom("contest").selectAll().orderBy("id").execute();
    expect(contests.find((c) => c.id === "cf:2171")).toMatchObject({
      site: "cf",
      name: "Codeforces Round 1065 (Div. 3)",
      kind: "contest",
      starts_at: iso(1763649300),
      duration_s: 9000,
      metadata_source: "codeforces",
    });
    expect(contests.find((c) => c.id === "cf:2171")?.url?.endsWith("/contest/2171")).toBe(true);
    expect(contests.find((c) => c.id === "atcoder:abc363")).toMatchObject({
      name: "AtCoder Beginner Contest 363",
      duration_s: 6000,
      metadata_source: "atcoder-problems",
    });
  });
});

describe("judge sync provisional problems", () => {
  it("sync resolves a cf round provisional and raises its attempts to exact", async () => {
    // Arrange
    const db = await freshDb();
    const lookup = {
      site: "cf",
      method: "cf-round" as const,
      contestName: "codeforces round 1065 div.3",
      division: "3",
    };
    await seedProvisional(db, "local:cf-round-1065-div-3-a", { ...lookup, idx: "A" });
    await seedProvisional(
      db,
      "local:cf-round-1065-div-3-c1",
      { ...lookup, idx: "C1" },
      { sha: SHA_B },
    );

    // Act
    const report = await sync(db, { sources: ["codeforces"] });

    // Assert
    expect(await problem(db, "local:cf-round-1065-div-3-a")).toBeUndefined();
    expect(await problem(db, "cf:2171A")).toMatchObject({
      name: "Shizuku Hoshikawa and Farm Legs",
    });
    expect(await attemptsOf(db, "cf:2171A")).toMatchObject([
      { origin: "comp", code_sha256: SHA_A, identity_confidence: "exact" },
    ]);
    expect(await attemptsOf(db, "cf:2171C1")).toMatchObject([{ code_sha256: SHA_B }]);
    expect(
      await db.selectFrom("problem_alias").selectAll().orderBy("alias").execute(),
    ).toMatchObject([
      { alias: "local:cf-round-1065-div-3-a", problem_id: "cf:2171A", source: "sync-judges" },
      { alias: "local:cf-round-1065-div-3-c1", problem_id: "cf:2171C1", source: "sync-judges" },
    ]);
    expect(await count(db, "problem_lookup")).toBe(0);
    expect(report.resolutions).toContainEqual({
      problemId: "local:cf-round-1065-div-3-a",
      method: "cf-round",
      target: "cf:2171A",
      reason: null,
    });
  });

  it("sync leaves a cf round provisional whose letter is not in the contest", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(db, "local:cf-round-1065-div-3-z", {
      site: "cf",
      method: "cf-round",
      contestName: "codeforces round 1065 div.3",
      division: "3",
      idx: "Z",
    });

    // Act
    const report = await sync(db, { sources: ["codeforces"] });

    // Assert
    expect(await problem(db, "local:cf-round-1065-div-3-z")).toBeDefined();
    expect(report.resolutions[0]?.target).toBeNull();
    expect(report.resolutions[0]?.reason).toMatch(/no problem Z/);
  });

  it("sync resolves a cses name provisional", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(db, "local:cses-two-knights", {
      site: "cses",
      method: "cses-name",
      name: "two knights",
    });

    // Act
    await sync(db, { sources: ["cses"] });

    // Assert
    expect(await problem(db, "local:cses-two-knights")).toBeUndefined();
    expect(await problem(db, "cses:1072")).toMatchObject({
      name: "Two Knights",
      metadata_source: "cses",
    });
    expect(await attemptsOf(db, "cses:1072")).toMatchObject([{ identity_confidence: "heuristic" }]);
  });

  it("sync resolves a problem name provisional preferring my submissions", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(db, "local:cf-meaningless-operations", {
      site: "cf",
      method: "problem-name",
      name: "meaningless operations",
    });
    await seedProvisional(
      db,
      "local:atcoder-tashizan",
      { site: "atcoder", method: "problem-name", name: "足し算" },
      { sha: SHA_B },
    );
    const mine = {
      id: 1,
      epoch_second: 1_700_000_000,
      problem_id: "abc021_a",
      contest_id: "abc021",
      user_id: "lubu-owner",
      language: "C++ 20 (gcc 12.2)",
      point: 100,
      length: 100,
      result: "AC",
      execution_time: 1,
    };
    const http = fixtureHttp({
      override: (url) =>
        url.includes("/user/submissions") && new URL(url).searchParams.get("from_second") === "0"
          ? JSON.stringify([mine])
          : null,
    });

    // Act
    await sync(db, { http, sources: ["codeforces", "atcoder"] });

    // Assert
    expect(await attemptsOf(db, "cf:1110C")).toMatchObject([
      { origin: "comp" },
      { origin: "cf-api" },
      { origin: "cf-api" },
    ]);
    expect((await attemptsOf(db, "atcoder:abc021_a")).map((a) => a.origin)).toEqual([
      "comp",
      "atcoder-api",
    ]);
    expect(await problem(db, "local:atcoder-tashizan")).toBeUndefined();
  });

  it("sync leaves an ambiguous problem name unresolved", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(db, "local:cf-good-string", {
      site: "cf",
      method: "problem-name",
      name: "good string",
    });
    await seedProvisional(
      db,
      "local:cf-catshock",
      { site: "cf", method: "problem-name", name: "catshock" },
      { sha: SHA_B },
    );

    // Act
    const report = await sync(db, { sources: ["codeforces"] });

    // Assert
    expect(await problem(db, "local:cf-good-string")).toBeDefined();
    expect(await count(db, "problem_lookup")).toBe(2);
    const reasons = Object.fromEntries(report.resolutions.map((r) => [r.problemId, r.reason]));
    expect(reasons["local:cf-good-string"]).toMatch(/3 problems/);
    expect(reasons["local:cf-catshock"]).toMatch(/no problem/);
  });

  it("sync merges an attempt whose code is already on the real problem", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    await seedCompAttempt(db, "cf:2171A", SHA_A, "exact");
    await seedProvisional(db, "local:cf-round-1065-div-3-a", {
      site: "cf",
      method: "cf-round",
      contestName: "codeforces round 1065 div.3",
      division: "3",
      idx: "A",
    });

    // Act
    await sync(db, { sources: ["codeforces"], handles: {} });

    // Assert
    expect(await attemptsOf(db, "cf:2171A")).toMatchObject([
      { code_sha256: SHA_A, identity_confidence: "exact" },
    ]);
    expect(await count(db, "attempt")).toBe(1);
    expect(await problem(db, "local:cf-round-1065-div-3-a")).toBeUndefined();
  });

  it("sync leaves contest-name and manual lookups untouched", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(db, "local:cf-first-contest-a", {
      site: "cf",
      method: "contest-name",
      contestName: "first contest",
      idx: "A",
    });
    await seedProvisional(
      db,
      "local:usaco-x",
      { site: "usaco", method: "manual", name: "x" },
      { sha: SHA_B },
    );

    // Act
    const report = await sync(db);

    // Assert
    expect(await count(db, "problem_lookup")).toBe(2);
    expect(report.resolutions).toEqual([]);
    expect(report.pending).toEqual([
      { site: "cf", method: "contest-name", count: 1 },
      { site: "usaco", method: "manual", count: 1 },
    ]);
  });
});

describe("judge sync and the comp import", () => {
  let repo = "";
  let massCommit = "";
  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), "lubu-comp-"));
    ({ massCommit } = createCompFixture(repo));
  });
  afterAll(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  function rules(): ImportRules {
    const base = loadImportRules();
    return {
      ...base,
      exclude: [
        ...base.exclude,
        {
          kind: "commit",
          value: massCommit,
          subject: MASS_COMMIT_SUBJECT,
          reason: "mass commit",
          examples: [],
        },
      ],
    };
  }

  it("comp import after a sync does not recreate a resolved provisional", async () => {
    // Arrange
    const db = await freshDb();
    const dataDir = mkdtempSync(join(tmpdir(), "lubu-data-"));
    dirs.push(dataDir);
    const options = {
      repo,
      ref: "HEAD",
      env: hermeticGitEnv(),
      rules: rules(),
      overrides: [],
      db,
      dataDir,
      clock: fixedClock(NOW),
    };
    await importComp(options);
    await sync(db, { sources: ["codeforces", "cses"], handles: {} });
    const attemptsBefore = await count(db, "attempt");

    // Act
    const again = await importComp(options);

    // Assert
    expect(await problem(db, "local:cf-round-1065-div-3-a")).toBeUndefined();
    expect(await problem(db, "local:cses-two-knights")).toBeUndefined();
    expect(again.solutions.find((s) => s.path === "contest/57/a.cpp")?.problemId).toBe("cf:2171A");
    expect(again.solutions.find((s) => s.path === "questions/two_knights/a.cpp")?.problemId).toBe(
      "cses:1072",
    );
    expect(await count(db, "attempt")).toBe(attemptsBefore);
  });
});

describe("judge sync submissions", () => {
  it("sync imports my cf submissions as attempts", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    const report = await sync(db, { sources: ["codeforces"] });

    // Assert
    const attempts = await db
      .selectFrom("attempt")
      .selectAll()
      .where("origin", "=", "cf-api")
      .execute();
    expect(attempts).toHaveLength(11);
    expect(report.sources[0]?.attemptsAdded).toBe(11);
    const byId = new Map(attempts.map((a) => [a.external_id, a]));
    expect(byId.get("391709468")).toMatchObject({
      problem_id: "cf:1110C",
      verdict: "WA",
      verdict_presumed: 0,
      message: null,
      submitted_at: iso(1790109722),
      submitted_at_precision: "exact",
      language: "C++23 (GCC 14-64, msys2)",
      failed_test: 3,
      time_ms: 31,
      memory_kb: 0,
      code_sha256: null,
      code_path: null,
      participation_id: null,
      identity_confidence: "exact",
      created_at: STAMP,
    });
    expect(byId.get("344325226")).toMatchObject({
      verdict: "UNKNOWN",
      message: "IDLENESS_LIMIT_EXCEEDED",
    });
    expect(byId.get("368375655")).toMatchObject({ verdict: "CE", failed_test: null });
    expect(byId.get("391710201")).toMatchObject({ verdict: "AC", failed_test: null });
    expect(byId.get("390267686")).toMatchObject({ verdict: "MLE" });
  });

  it("sync imports my atcoder submissions as attempts", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    await sync(db, { sources: ["atcoder"] });

    // Assert
    const attempts = await db
      .selectFrom("attempt")
      .selectAll()
      .where("origin", "=", "atcoder-api")
      .orderBy("submitted_at")
      .execute();
    expect(attempts).toHaveLength(7);
    expect(attempts[0]).toMatchObject({
      problem_id: "atcoder:abc363_a",
      verdict: "AC",
      external_id: "55773725",
      submitted_at: iso(1721477064),
      submitted_at_precision: "exact",
      language: "C++ 20 (gcc 12.2)",
      time_ms: 1,
      memory_kb: null,
      failed_test: null,
    });
    expect(attempts.map((a) => a.verdict).sort()).toEqual([
      "AC",
      "AC",
      "CE",
      "MLE",
      "RE",
      "TLE",
      "WA",
    ]);
    expect(await problem(db, "atcoder:abc363_a")).toMatchObject({
      name: "Piling Up",
      contest_id: "atcoder:abc363",
    });
  });

  it("sync run twice adds nothing the second time", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    await sync(db, { gempro: TOKEN });
    const tables = ["problem", "contest", "attempt", "participation", "problem_label"] as const;
    const before = await Promise.all(tables.map((t) => count(db, t)));

    // Act
    const second = await sync(db, { gempro: TOKEN });

    // Assert
    expect(await Promise.all(tables.map((t) => count(db, t)))).toEqual(before);
    expect(second.sources.map((s) => s.attemptsAdded)).toEqual([0, 0, 0, 0]);
    expect(second.sources.map((s) => s.participationsAdded)).toEqual([0, 0, 0, 0]);
  });

  it("sync judges writes the codeforces and cses catalogs once", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    await sync(db, { sources: ["codeforces", "cses"] });
    await sync(db, { sources: ["codeforces", "cses"] });
    const rows = await db.selectFrom("catalog_problem").selectAll().execute();

    // Assert
    expect(rows.filter((r) => r.site === "cf")).toHaveLength(29);
    expect(rows.filter((r) => r.site === "cses")).toHaveLength(60);
    expect(rows.find((r) => r.site === "cf" && r.code === "2171A")).toEqual({
      site: "cf",
      code: "2171A",
      contest_id: "cf:2171",
      idx: "A",
      name: "Shizuku Hoshikawa and Farm Legs",
      rating: 800,
      solved_count: 39571,
      category: null,
      tags_json: JSON.stringify(["brute force", "math"]),
      updated_at: STAMP,
    });
    expect(rows.find((r) => r.site === "cses" && r.code === "1072")).toEqual({
      site: "cses",
      code: "1072",
      contest_id: null,
      idx: null,
      name: "Two Knights",
      rating: null,
      solved_count: 62728,
      category: "Introductory Problems",
      tags_json: "[]",
      updated_at: STAMP,
    });
  });

  it("sync creates the problem of a submission outside the database", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    await sync(db, { sources: ["codeforces"] });

    // Assert
    expect(await problem(db, "cf:106796A")).toMatchObject({
      contest_id: "cf:106796",
      idx: "A",
      name: "Acorn Quarrels",
      metadata_source: "codeforces",
    });
    expect((await problem(db, "cf:106796A"))?.url?.endsWith("/gym/106796/problem/A")).toBe(true);
    expect(
      await db.selectFrom("contest").selectAll().where("id", "=", "cf:106796").executeTakeFirst(),
    ).toMatchObject({ name: "2025-2026 ICPC North America Championship (NAC 2026)" });
    expect(await problem(db, "cf:459D")).toMatchObject({ name: "Pashmak and Parmida's problem" });
  });

  it("sync never stores a teammate handle", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    await sync(db);

    // Assert
    const tables = ["problem", "contest", "attempt", "participation", "problem_label"] as const;
    const dump = JSON.stringify(
      await Promise.all(tables.map((t) => db.selectFrom(t).selectAll().execute())),
    );
    expect(dump).not.toContain("teammate");
    expect(dump).not.toContain("team-1");
    expect(dump).not.toContain("lubu-owner");
  });

  it("sync records rated contests as live participations", async () => {
    // Arrange
    const db = await freshDb();
    const ratings = (fixtureJson("codeforces/user.rating.json") as { result: unknown[] }).result;

    // Act
    const report = await sync(db, { sources: ["codeforces"] });

    // Assert
    const live = await db
      .selectFrom("participation")
      .selectAll()
      .where("mode", "=", "live")
      .execute();
    expect(live.map((p) => p.contest_id).sort()).toEqual(
      ["cf:106796", "cf:1996", "cf:2003", "cf:2162", "cf:2183", "cf:2198"].sort(),
    );
    expect(ratings).toHaveLength(4);
    const hello = live.find((p) => p.contest_id === "cf:2183");
    expect(hello).toMatchObject({
      rank: 741,
      rating_before: 1676,
      rating_after: 1797,
      source: "cf-api",
      external_id: "2183",
      created_at: STAMP,
    });
    const [helloAttempt] = await attemptsOf(db, "cf:2183D2");
    expect(helloAttempt?.participation_id).toBe(hello?.id);
    expect(report.sources[0]?.participationsAdded).toBe(7);
  });

  it("sync links virtual submissions to a virtual participation", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    await sync(db, { sources: ["codeforces"] });

    // Assert
    const virtual = await db
      .selectFrom("participation")
      .selectAll()
      .where("mode", "=", "virtual")
      .execute();
    expect(virtual).toMatchObject([
      { contest_id: "cf:2102", started_at: iso(1752051900), rank: null, source: "cf-api" },
    ]);
    const linked = await db
      .selectFrom("attempt")
      .select("participation_id")
      .where("problem_id", "in", ["cf:2102A", "cf:2102B"])
      .execute();
    expect(linked.map((a) => a.participation_id)).toEqual([virtual[0]?.id, virtual[0]?.id]);
  });
});

describe("judge sync labels", () => {
  it("sync labels problems from judge tags", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    await seedProblem(db, "cses:1072");
    const expectedCf = [
      ...new Set([...nodesFor("codeforces", "brute force"), ...nodesFor("codeforces", "math")]),
    ];

    // Act
    const report = await sync(db, { handles: {} });

    // Assert
    const labels = await db
      .selectFrom("problem_label")
      .selectAll()
      .where("problem_id", "=", "cf:2171A")
      .execute();
    expect(labels.map((l) => l.node_id).sort()).toEqual(expectedCf.sort());
    for (const label of labels) {
      expect(label).toMatchObject({
        role: "secondary",
        confidence: 1,
        source: "judge-tag",
        agent_run_id: null,
        taxonomy_version: TAXONOMY.version,
        created_at: STAMP,
      });
      expect(label.source_detail).toMatch(/^codeforces:/);
    }
    const cses = await db
      .selectFrom("problem_label")
      .selectAll()
      .where("problem_id", "=", "cses:1072")
      .execute();
    expect(cses.map((l) => l.node_id)).toEqual([...nodesFor("cses", "Introductory Problems")]);
    expect(cses[0]?.source_detail).toBe("cses:Introductory Problems");
    expect(report.labels).toContainEqual({ site: "cf", problems: 1, labelled: 1 });
    expect(report.labels).toContainEqual({ site: "cses", problems: 1, labelled: 1 });
  });

  it("sync replaces its own labels on a second run", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    await sync(db, { sources: ["codeforces"], handles: {} });
    const first = await count(db, "problem_label");
    const http = fixtureHttp({
      override: (url) =>
        url.includes("problemset.problems")
          ? JSON.stringify({
              status: "OK",
              result: {
                problems: [
                  {
                    contestId: 2171,
                    index: "A",
                    name: "Shizuku Hoshikawa and Farm Legs",
                    tags: ["dp"],
                  },
                ],
                problemStatistics: [],
              },
            })
          : null,
    });

    // Act
    await sync(db, { sources: ["codeforces"], handles: {} });
    const again = await count(db, "problem_label");
    await syncJudges({
      db,
      http,
      clock: fixedClock(NOW),
      taxonomy: TAXONOMY,
      handles: {},
      sources: ["codeforces"],
    });

    // Assert
    expect(again).toBe(first);
    const labels = await db
      .selectFrom("problem_label")
      .select("node_id")
      .where("problem_id", "=", "cf:2171A")
      .execute();
    expect(labels.map((l) => l.node_id)).toEqual([...nodesFor("codeforces", "dp")]);
  });

  it("sync keeps labels of other sources", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    await db
      .insertInto("problem_label")
      .values({
        problem_id: "cf:2171A",
        node_id: "greedy",
        role: "primary",
        confidence: 0.9,
        source: "manual",
        taxonomy_version: TAXONOMY.version,
        created_at: STAMP,
      })
      .execute();

    // Act
    await sync(db, { sources: ["codeforces"], handles: {} });
    await sync(db, { sources: ["codeforces"], handles: {} });

    // Assert
    const manual = await db
      .selectFrom("problem_label")
      .selectAll()
      .where("source", "=", "manual")
      .execute();
    expect(manual).toMatchObject([{ problem_id: "cf:2171A", node_id: "greedy", role: "primary" }]);
  });

  it("sync reports unmapped tags", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    const http = fixtureHttp({
      override: (url) =>
        url.includes("problemset.problems")
          ? JSON.stringify({
              status: "OK",
              result: {
                problems: [
                  { contestId: 2171, index: "A", name: "Shizuku", tags: ["communication", "math"] },
                ],
                problemStatistics: [],
              },
            })
          : null,
    });

    // Act
    const report = await sync(db, { http, sources: ["codeforces"], handles: {} });

    // Assert
    expect(report.sources[0]?.unmappedTags).toEqual(["communication"]);
  });
});

describe("judge sync failures", () => {
  it("sync given a failing source records the failure and runs the others", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    await seedProblem(db, "atcoder:abc363_a");
    const http = fixtureHttp({ fail: (url) => new URL(url).hostname === "kenkoooo.com" });

    // Act
    const report = await sync(db, { http });

    // Assert
    expect(report.sources.map((s) => [s.source, s.status])).toEqual([
      ["codeforces", "ok"],
      ["atcoder", "failed"],
      ["cses", "ok"],
      ["gempro", "ok"],
    ]);
    expect(report.sources[1]?.error).toMatch(/fixture failure/);
    expect(await problem(db, "atcoder:abc363_a")).toMatchObject({
      name: null,
      metadata_source: "comp",
    });
    expect(await problem(db, "cf:2171A")).toMatchObject({ metadata_source: "codeforces" });
    expect(
      await db.selectFrom("attempt").selectAll().where("origin", "=", "atcoder-api").execute(),
    ).toEqual([]);
  });

  it("sync given a source failing after its catalog writes nothing for it", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "cf:2171A");
    const http = fixtureHttp({ fail: (url) => url.includes("user.rating") });

    // Act
    const report = await sync(db, { http, sources: ["codeforces"] });

    // Assert
    expect(report.sources[0]?.status).toBe("failed");
    expect(await problem(db, "cf:2171A")).toMatchObject({ name: null, metadata_source: "comp" });
    expect(await count(db, "attempt")).toBe(0);
    expect(await count(db, "contest")).toBe(0);
  });

  it("sync without a handle skips my submissions with a warning", async () => {
    // Arrange
    const db = await freshDb();
    const http = fixtureHttp();

    // Act
    const report = await sync(db, { http, handles: {} });

    // Assert
    expect(await count(db, "attempt")).toBe(0);
    expect(report.sources[0]?.warnings).toContain(
      "no codeforces handle: my submissions were skipped",
    );
    expect(report.sources[1]?.warnings).toContain("no atcoder handle: my submissions were skipped");
    expect(
      http.calls.some((u) => u.includes("user.status") || u.includes("/user/submissions")),
    ).toBe(false);
  });

  it("sync given a gym contest missing from the list warns and names it by id", async () => {
    // Arrange
    const db = await freshDb();
    const http = fixtureHttp({
      override: (url) => (url.includes("gym=true") ? '{"status":"OK","result":[]}' : null),
    });

    // Act
    const report = await sync(db, { http, sources: ["codeforces"] });

    // Assert
    expect(report.sources[0]?.status).toBe("ok");
    expect(report.sources[0]?.warnings).toContain(
      "gym 106796 is not in the gym list: named by its id",
    );
    expect(
      await db.selectFrom("contest").selectAll().where("id", "=", "cf:106796").executeTakeFirst(),
    ).toMatchObject({ name: "Gym 106796", starts_at: null });
  });
});

describe("judge sync gempro", () => {
  const gemproLookup = (fields: { contestName?: string; idx?: string; name?: string }) => ({
    site: "gempro",
    method: "gempro" as const,
    ...fields,
  });

  it("sync resolves a gempro contest provisional by title and letter", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(
      db,
      "local:gempro-educational-contest-1-b",
      gemproLookup({ contestName: "gempro educational contest 1", idx: "B" }),
    );
    await seedProvisional(
      db,
      "local:gempro-training-contest-19-a",
      gemproLookup({ contestName: "training contest 19", idx: "A" }),
      { sha: SHA_B },
    );

    // Act
    const report = await sync(db, { sources: ["gempro"] });

    // Assert
    expect(await problem(db, "local:gempro-educational-contest-1-b")).toBeUndefined();
    expect(await attemptsOf(db, "gempro:gempro-edu-1-b")).toMatchObject([{ origin: "comp" }]);
    expect(await attemptsOf(db, "gempro:training-19-a")).toMatchObject([{ code_sha256: SHA_B }]);
    expect(report.resolutions).toContainEqual({
      problemId: "local:gempro-training-contest-19-a",
      method: "gempro",
      target: "gempro:training-19-a",
      reason: null,
    });
    expect(
      await db
        .selectFrom("problem_alias")
        .select("problem_id")
        .where("alias", "=", "local:gempro-educational-contest-1-b")
        .executeTakeFirst(),
    ).toEqual({ problem_id: "gempro:gempro-edu-1-b" });
  });

  it("sync resolves a gempro list item by its number", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(
      db,
      "local:gempro-tem-que-saber-bfs-9",
      gemproLookup({ contestName: "tem que saber - bfs", idx: "9" }),
    );

    // Act
    await sync(db, { sources: ["gempro"] });

    // Assert
    expect(await problem(db, "gempro:tqs-bfs-09")).toMatchObject({
      contest_id: "gempro:tqs-bfs",
      idx: "9",
      metadata_source: "gempro",
    });
    expect(await attemptsOf(db, "gempro:tqs-bfs-09")).toHaveLength(1);
  });

  it("sync resolves a gempro problem by its title", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(
      db,
      "local:gempro-gats-and-the-milk-trail",
      gemproLookup({ name: "gats and the milk trail" }),
    );
    await seedProvisional(
      db,
      "local:gempro-o-xor-do-pico",
      gemproLookup({ name: "o xor do pico" }),
      { sha: SHA_B },
    );

    // Act
    await sync(db, { sources: ["gempro"] });

    // Assert
    expect(await attemptsOf(db, "gempro:gats-10")).toHaveLength(1);
    expect(await problem(db, "gempro:training-1-h")).toMatchObject({
      name: "O XOR do Pico",
      contest_id: "gempro:training-1",
      idx: "H",
    });
  });

  it("sync leaves a gempro contest missing from the site unresolved", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(
      db,
      "local:gempro-contest-5-a",
      gemproLookup({ contestName: "gempro contest 5", idx: "A" }),
    );
    await seedProvisional(
      db,
      "local:gempro-training-contest-19-z",
      gemproLookup({ contestName: "training contest 19", idx: "Z" }),
      { sha: SHA_B },
    );

    // Act
    const report = await sync(db, { sources: ["gempro"] });

    // Assert
    expect(await count(db, "problem_lookup")).toBe(2);
    const reasons = Object.fromEntries(report.resolutions.map((r) => [r.problemId, r.reason]));
    expect(reasons["local:gempro-contest-5-a"]).toMatch(
      /no gempro contest or list matches "gempro contest 5"/,
    );
    expect(reasons["local:gempro-training-contest-19-z"]).toMatch(/no problem Z in training-19/);
  });

  it("sync leaves a gempro contest with two matches on the site unresolved", async () => {
    // Arrange
    const db = await freshDb();
    await seedProvisional(
      db,
      "local:gempro-training-contest-19-a",
      gemproLookup({ contestName: "training contest 19", idx: "A" }),
    );
    const twin = {
      ...(fixtureJson("gempro/contest-training-19.json") as object),
      slug: "training-19-twin",
    };
    const http = fixtureHttp({
      override: (url) => {
        const path = new URL(url).pathname;
        if (path.endsWith("/contests/training-19-twin")) return JSON.stringify(twin);
        if (path.endsWith("/contests")) {
          const list = fixtureJson("gempro/contests.json") as { items: { slug: string }[] };
          const original = list.items.find((c) => c.slug === "training-19");
          return JSON.stringify({
            items: [...list.items, { ...original, slug: "training-19-twin" }],
          });
        }
        return null;
      },
    });

    // Act
    const report = await sync(db, { http, sources: ["gempro"] });

    // Assert
    expect(report.resolutions[0]?.target).toBeNull();
    expect(report.resolutions[0]?.reason).toMatch(
      /2 gempro contests or lists match "training contest 19"/,
    );
  });

  it("sync fills gempro problems and creates contests and lists", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "gempro:pratica-3-a");
    await seedProblem(db, "gempro:tqs-bfs-01");

    // Act
    await sync(db, { sources: ["gempro"] });

    // Assert
    expect(await problem(db, "gempro:pratica-3-a")).toMatchObject({
      contest_id: "gempro:pratica-3",
      idx: "A",
      metadata_source: "gempro",
      difficulty: null,
    });
    expect((await problem(db, "gempro:pratica-3-a"))?.url?.endsWith("/problems/pratica-3-a")).toBe(
      true,
    );
    const contests = await db
      .selectFrom("contest")
      .selectAll()
      .where("site", "=", "gempro")
      .execute();
    expect(contests.find((c) => c.id === "gempro:pratica-3")).toMatchObject({
      name: "Contest de Prática 3",
      kind: "contest",
      starts_at: "2026-11-23T18:00:00.000Z",
      duration_s: 7200,
      metadata_source: "gempro",
    });
    expect(contests.find((c) => c.id === "gempro:tqs-bfs")).toMatchObject({
      name: "Tem Que Saber - BFS",
      kind: "list",
      starts_at: null,
    });
  });

  it("sync imports my gempro submissions as attempts", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    const report = await sync(db, { sources: ["gempro"], gempro: TOKEN });

    // Assert
    const attempts = await db
      .selectFrom("attempt")
      .selectAll()
      .where("origin", "=", "gempro")
      .execute();
    expect(attempts).toHaveLength(10);
    expect(report.sources[0]?.attemptsAdded).toBe(10);
    expect(
      attempts.find((a) => a.external_id === "b93a943b-4e29-418a-a679-e39f6b368259"),
    ).toMatchObject({
      problem_id: "gempro:tqs-bfs-09",
      verdict: "AC",
      submitted_at: "2026-11-24T18:59:52.928Z",
      submitted_at_precision: "exact",
      language: "cpp20",
      time_ms: 164,
      memory_kb: 0,
      participation_id: null,
      identity_confidence: "exact",
    });
    expect(attempts.map((a) => a.verdict).sort()).toEqual([
      "AC",
      "AC",
      "AC",
      "AC",
      "AC",
      "AC",
      "CE",
      "RE",
      "TLE",
      "WA",
    ]);
    expect(await problem(db, "gempro:training-18-a")).toMatchObject({
      name: null,
      contest_id: null,
    });
  });

  it("sync links gempro submissions during a contest to a live participation", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    await sync(db, { sources: ["gempro"], gempro: TOKEN });

    // Assert
    const participations = await db.selectFrom("participation").selectAll().execute();
    expect(participations).toMatchObject([
      {
        contest_id: "gempro:pratica-3",
        mode: "live",
        started_at: "2026-11-23T18:00:00.000Z",
        source: "gempro",
        external_id: "pratica-3",
      },
    ]);
    const linked = await db
      .selectFrom("attempt")
      .select("participation_id")
      .where("problem_id", "like", "gempro:pratica-3-%")
      .execute();
    expect(linked.map((a) => a.participation_id)).toEqual([
      participations[0]?.id,
      participations[0]?.id,
      participations[0]?.id,
    ]);
  });

  it("sync without gempro credentials skips my submissions with a warning", async () => {
    // Arrange
    const db = await freshDb();
    const http = fixtureHttp();

    // Act
    const report = await sync(db, { http, sources: ["gempro"] });

    // Assert
    expect(report.sources[0]?.status).toBe("ok");
    expect(report.sources[0]?.warnings).toContain(
      "no gempro credentials: my submissions were skipped",
    );
    expect(await count(db, "attempt")).toBe(0);
    expect(http.calls.some((u) => u.includes("/auth/") || u.includes("/me/"))).toBe(false);
  });

  it("sync given a refused gempro login fails only the gempro source", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db, "gempro:pratica-3-a");
    const http = fixtureHttp({ fail: (url) => url.includes("/auth/login") });

    // Act
    const report = await sync(db, {
      http,
      sources: ["cses", "gempro"],
      gempro: { user: "owner-handle", password: "fixture-secret-pw" },
    });

    // Assert
    expect(report.sources.map((s) => [s.source, s.status])).toEqual([
      ["cses", "ok"],
      ["gempro", "failed"],
    ]);
    expect(report.sources[1]?.error).toMatch(/^gempro: login/);
    expect(report.sources[1]?.error).not.toContain("fixture-secret-pw");
    expect(await problem(db, "gempro:pratica-3-a")).toMatchObject({ metadata_source: "comp" });
  });

  it("sync persists peer benchmarks for participated codeforces contests", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    const first = await sync(db, { sources: ["codeforces"] });
    const second = await sync(db, { sources: ["codeforces"] });

    // Assert
    expect(first.sources[0]?.status).toBe("ok");
    const rows = await db
      .selectFrom("contest_peer_benchmark")
      .selectAll()
      .orderBy("problem_id")
      .orderBy("band")
      .execute();
    expect(rows).toEqual([
      {
        problem_id: "cf:2183D2",
        contest_id: "cf:2183",
        band: "higher",
        median_minutes: 10,
        p25_minutes: 8,
        p75_minutes: 12,
        sample_size: 9,
        rating_low: 1876,
        rating_high: 2076,
        source: "cf-api",
        fetched_at: STAMP,
      },
      {
        problem_id: "cf:2183D2",
        contest_id: "cf:2183",
        band: "peer",
        median_minutes: 20,
        p25_minutes: 16,
        p75_minutes: 24,
        sample_size: 9,
        rating_low: 1576,
        rating_high: 1776,
        source: "cf-api",
        fetched_at: STAMP,
      },
    ]);
    // Idempotent on re-sync
    expect(second.benchmarks?.find((b) => b.contestId === "cf:2183")).toEqual({
      contestId: "cf:2183",
      site: "cf",
      status: "ok",
      rowsWritten: 2,
      reason: null,
    });
  });

  it("sync skips peer benchmark gracefully when judge source has no standings", async () => {
    // Arrange: seed an AtCoder virtual participation (kenkoooo does not emit participations)
    const db = await freshDb();
    await db
      .insertInto("contest")
      .values({
        id: "atcoder:abc363",
        site: "atcoder",
        name: "ABC 363",
        created_at: STAMP,
        updated_at: STAMP,
      })
      .execute();
    await db
      .insertInto("participation")
      .values({
        contest_id: "atcoder:abc363",
        mode: "virtual",
        started_at: STAMP,
        source: "cli",
        created_at: STAMP,
      })
      .execute();

    // Act: sync atcoder (no public standings), gempro (no public standings), and CF with a throwing/unavailable contest
    const report = await syncJudges({
      db,
      http: fixtureHttp(),
      clock: fixedClock(NOW),
      taxonomy: TAXONOMY,
      handles: OWNER,
      gempro: TOKEN,
      sources: ["codeforces", "atcoder", "gempro"],
      // Require 20 samples so CF 2183 (9 per band) hits insufficient samples cleanly
      benchmarkConfig: { minSampleSize: 20 },
    });

    // Assert: every source succeeds despite skipped/unavailable benchmarks
    expect(report.sources.map((s) => [s.source, s.status])).toEqual([
      ["codeforces", "ok"],
      ["atcoder", "ok"],
      ["gempro", "ok"],
    ]);
    const benchmarks = report.benchmarks ?? [];
    const cf2183 = benchmarks.find((b) => b.contestId === "cf:2183");
    const cfGym = benchmarks.find((b) => b.contestId === "cf:106796");
    const ac = benchmarks.find((b) => b.site === "atcoder");
    const gp = benchmarks.find((b) => b.site === "gempro");
    expect(cf2183).toMatchObject({ status: "skipped", rowsWritten: 0 });
    expect(cf2183?.reason).toMatch(/insufficient/i);
    expect(cfGym).toMatchObject({ status: "unavailable", rowsWritten: 0 });
    expect(cfGym?.reason).toMatch(/gym/i);
    expect(ac).toMatchObject({ status: "unavailable", rowsWritten: 0 });
    expect(ac?.reason).toMatch(/atcoder/i);
    expect(gp).toMatchObject({ status: "unavailable", rowsWritten: 0 });
    expect(gp?.reason).toMatch(/gempro/i);
    expect(await db.selectFrom("contest_peer_benchmark").selectAll().execute()).toEqual([]);
  });

  it("sync handles custom benchmark adapter errors and missing user rating without failing", async () => {
    // Arrange: seed an AtCoder participation and problem with no rating
    const db = await freshDb();
    await db
      .insertInto("contest")
      .values({
        id: "atcoder:abc363",
        site: "atcoder",
        name: "ABC 363",
        created_at: STAMP,
        updated_at: STAMP,
      })
      .execute();
    await db
      .insertInto("participation")
      .values({
        contest_id: "atcoder:abc363",
        mode: "virtual",
        started_at: STAMP,
        source: "cli",
        created_at: STAMP,
      })
      .execute();

    // Act 1: throwing custom adapter is recorded as unavailable
    const throwing = await syncJudges({
      db,
      http: fixtureHttp(),
      clock: fixedClock(NOW),
      taxonomy: TAXONOMY,
      handles: OWNER,
      sources: ["atcoder"],
      benchmarkSources: {
        atcoder: {
          site: "atcoder",
          fetchContestSamples: () => Promise.reject(new Error("standings offline")),
        },
      },
    });
    // Act 2: ok adapter with null userRating is skipped cleanly
    const noRating = await syncJudges({
      db,
      http: fixtureHttp(),
      clock: fixedClock(NOW),
      taxonomy: TAXONOMY,
      handles: OWNER,
      sources: ["atcoder"],
      benchmarkSources: {
        atcoder: {
          site: "atcoder",
          fetchContestSamples: () =>
            Promise.resolve({ status: "ok", source: "custom", samplesByProblem: new Map() }),
        },
      },
    });

    // Assert
    expect(throwing.sources[0]?.status).toBe("ok");
    expect(throwing.benchmarks).toEqual([
      {
        contestId: "atcoder:abc363",
        site: "atcoder",
        status: "unavailable",
        rowsWritten: 0,
        reason: "standings offline",
      },
    ]);
    expect(noRating.sources[0]?.status).toBe("ok");
    expect(noRating.benchmarks).toEqual([
      {
        contestId: "atcoder:abc363",
        site: "atcoder",
        status: "skipped",
        rowsWritten: 0,
        reason: "no user rating available to form peer bands",
      },
    ]);
  });
});
