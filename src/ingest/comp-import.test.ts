import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { sql, type Kysely } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { seedRecall } from "../../tests/fixtures/capture.ts";
import {
  COMP_HISTORY,
  EXPECTED_EXCLUSIONS,
  EXPECTED_NON_SOURCE,
  EXPECTED_SOLUTIONS,
  MASS_COMMIT_SUBJECT,
  cpp,
  createCompFixture,
  createRepo,
  hermeticGitEnv,
} from "../../tests/fixtures/comp-repo.ts";
import { fixedClock } from "../core/clock.ts";
import { sha256Hex } from "../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import { importComp, type ImportReport } from "./comp-import.ts";
import { loadImportRules, type ImportRules, type Override } from "./config.ts";

const NOW = Date.UTC(2026, 10, 26, 12);
const dirs: string[] = [];
const dbs: Kysely<Database>[] = [];
let repo = "";
let massCommit = "";
let hashes: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "lubu-comp-"));
  ({ hashes, massCommit } = createCompFixture(repo));
});

afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
});

afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** The real rules plus one that excludes the fixture's mass commit. */
function fixtureRules(): ImportRules {
  const rules = loadImportRules();
  return {
    ...rules,
    exclude: [
      ...rules.exclude,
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

async function setup(): Promise<{ db: Kysely<Database>; dataDir: string }> {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);
  return { db, dataDir: tempDir("lubu-data-") };
}

function run(
  ctx: { db: Kysely<Database>; dataDir: string },
  extra: { overrides?: Override[]; ref?: string } = {},
): Promise<ImportReport> {
  return importComp({
    repo,
    ref: extra.ref ?? "HEAD",
    env: hermeticGitEnv(),
    rules: fixtureRules(),
    overrides: extra.overrides ?? [],
    db: ctx.db,
    dataDir: ctx.dataDir,
    clock: fixedClock(NOW),
  });
}

function override(fields: Partial<Override> & { path: string }): Override {
  return {
    ignore: false,
    problem: null,
    contest: null,
    name: null,
    url: null,
    reason: "test",
    ...fields,
  };
}

const byPath = (report: ImportReport) =>
  Object.fromEntries(report.solutions.map((s) => [s.path, [s.problemId, s.identity.confidence]]));

/** Every file under `dir` with its content hash and modification time. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (abs: string) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const path = join(abs, entry.name);
      if (entry.isDirectory()) walk(path);
      else {
        const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
        out[relative(dir, path)] = `${digest} ${statSync(path).mtimeMs}`;
      }
    }
  };
  walk(dir);
  return out;
}

describe("comp import", () => {
  it("import creates one presumed AC attempt per main solution with the commit date as upper bound", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const report = await run(ctx);
    const attempts = await ctx.db.selectFrom("attempt").selectAll().orderBy("source_ref").execute();

    // Assert
    expect(byPath(report)).toEqual(Object.fromEntries(Object.entries(EXPECTED_SOLUTIONS)));
    expect(report.solutions.every((s) => s.status === "inserted")).toBe(true);
    expect(report.head).toBe(hashes.at(-1));
    expect(attempts).toHaveLength(Object.keys(EXPECTED_SOLUTIONS).length);
    for (const a of attempts) {
      expect([a.origin, a.verdict, a.verdict_presumed, a.submitted_at_precision]).toEqual([
        "comp",
        "AC",
        1,
        "upper-bound",
      ]);
      expect(a.problem_id).toBe(EXPECTED_SOLUTIONS[a.source_ref ?? ""]?.[0]);
      expect(a.identity_confidence).toBe(EXPECTED_SOLUTIONS[a.source_ref ?? ""]?.[1]);
      expect(a.created_at).toBe("2026-11-26T12:00:00.000Z");
      const code = readFileSync(join(ctx.dataDir, a.code_path ?? ""));
      expect(sha256Hex(code)).toBe(a.code_sha256);
    }
    const abc = attempts.find((a) => a.source_ref === "contest/60/a.cpp");
    expect(abc?.submitted_at).toBe("2025-03-01T15:00:00.000Z");
    expect(abc?.language).toBe("C++");
    expect(abc?.code_path).toBe(`code/${abc?.code_sha256?.slice(0, 2)}/${abc?.code_sha256}.cpp`);
    expect(attempts.find((a) => a.source_ref === "contest/186/b.py")?.language).toBe("Python");
    expect(attempts.find((a) => a.source_ref === "questions/cAPS_lOCK/src/Main.kt")?.language).toBe(
      "Kotlin",
    );
    const problem = await ctx.db
      .selectFrom("problem")
      .selectAll()
      .where("id", "=", "atcoder:abc406_a")
      .executeTakeFirst();
    expect([problem?.contest_id, problem?.idx, problem?.site, problem?.code]).toEqual([
      "atcoder:abc406",
      "A",
      "atcoder",
      "abc406_a",
    ]);
    const contest = await ctx.db
      .selectFrom("contest")
      .selectAll()
      .where("id", "=", "atcoder:abc406")
      .executeTakeFirst();
    expect(contest?.name).toBe("atcoder beginner contest 406");
    const lookup = await ctx.db
      .selectFrom("problem_lookup")
      .selectAll()
      .where("problem_id", "=", "local:cf-round-1065-div-3-a")
      .executeTakeFirst();
    expect(lookup).toMatchObject({
      source: "comp",
      site: "cf",
      method: "cf-round",
      contest_name: "codeforces round 1065 div.3",
      division: "3",
      idx: "A",
      name: null,
    });
    const lookups = await ctx.db.selectFrom("problem_lookup").select("problem_id").execute();
    const provisional = Object.values(EXPECTED_SOLUTIONS).filter(([id]) => id.startsWith("local:"));
    expect(lookups).toHaveLength(new Set(provisional.map(([id]) => id)).size);
  });

  it("renamed file keeps the date of the commit that first added it", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const report = await run(ctx);

    // Assert
    const monsters = report.solutions.find((s) => s.path === "questions/monsters_cses/main.cpp");
    expect(monsters?.date).toBe("2024-02-01T15:00:00.000Z");
    expect(monsters?.commit).toBe(
      hashes[COMP_HISTORY.findIndex((c) => c.subject.includes("Monsters"))],
    );
  });

  it("import reads the ref and ignores the working tree", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const head = await run(ctx);
    const older = await run(await setup(), { ref: "HEAD~1" });

    // Assert
    const paths = head.solutions.map((s) => s.path);
    expect(paths).toContain("questions/two_knights/a.cpp");
    expect(paths).not.toContain("questions/untracked/main.cpp");
    const edited = head.solutions.find((s) => s.path === "contest/186/a.cpp");
    expect(edited?.sha256).toBe(sha256Hex(Buffer.from(cpp("186a"))));
    expect(older.solutions.map((s) => s.path)).not.toContain("contest/186/a.cpp");
    expect(older.solutions.map((s) => s.path)).toContain("questions/monsters_cses/main.cpp");
  });

  it("import never writes to the repository", async () => {
    // Arrange
    const ctx = await setup();
    const before = snapshot(repo);

    // Act
    await run(ctx);
    await run(ctx);

    // Assert
    expect(snapshot(repo)).toEqual(before);
  });

  it("import excludes mass commits, auxiliaries, library copies and outputless files with their rule", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const report = await run(ctx);

    // Assert
    const rules = Object.fromEntries(report.excluded.map((e) => [e.path, e.rule]));
    expect(rules).toEqual({
      ...EXPECTED_EXCLUSIONS,
      "contest/10/a/main.cpp": `commit ${massCommit}`,
    });
    expect(report.nonSource).toBe(EXPECTED_NON_SOURCE);
  });

  it("second import inserts nothing", async () => {
    // Arrange
    const ctx = await setup();
    await run(ctx);
    const count = async (table: "attempt" | "problem" | "contest" | "problem_lookup") =>
      (
        await ctx.db
          .selectFrom(table)
          .select((eb) => eb.fn.countAll<number>().as("n"))
          .executeTakeFirstOrThrow()
      ).n;
    const before = [
      await count("attempt"),
      await count("problem"),
      await count("contest"),
      await count("problem_lookup"),
    ];

    // Act
    const second = await run(ctx);

    // Assert
    expect(second.solutions.every((s) => s.status === "unchanged")).toBe(true);
    expect([
      await count("attempt"),
      await count("problem"),
      await count("contest"),
      await count("problem_lookup"),
    ]).toEqual(before);
  });

  it("commit with lubu trailers is imported as exact", async () => {
    // Arrange: a title the grammar would read as a provisional gempro problem
    const ctx = await setup();
    const dir = tempDir("lubu-trailers-");
    const message = [
      "feat: add contest training contest 9 from gempro",
      "",
      "Kind: contest",
      "Problem: local:gempro-training-contest-9-a contest/1/a.cpp",
      "Problem: cf:4A contest/1/b.cpp",
      "Solved-At: 2026-11-20",
      "Lubu-Commit: 1",
    ].join("\n");
    createRepo(dir, [
      {
        subject: message,
        date: "2026-11-20T22:00:00-03:00",
        write: { "contest/1/a.cpp": cpp("9a"), "contest/1/b.cpp": cpp("9b") },
      },
    ]);

    // Act
    const report = await importComp({
      repo: dir,
      ref: "HEAD",
      env: hermeticGitEnv(),
      rules: loadImportRules(),
      overrides: [],
      db: ctx.db,
      dataDir: ctx.dataDir,
      clock: fixedClock(NOW),
    });

    // Assert
    expect(report.solutions.map((s) => [s.problemId, s.identity.confidence])).toEqual([
      ["local:gempro-training-contest-9-a", "exact"],
      ["cf:4A", "exact"],
    ]);
    const attempts = await ctx.db.selectFrom("attempt").selectAll().orderBy("id").execute();
    expect(attempts.map((a) => [a.submitted_at, a.submitted_at_precision])).toEqual([
      ["2026-11-21T01:00:00.000Z", "day"],
      ["2026-11-21T01:00:00.000Z", "day"],
    ]);
    expect(await ctx.db.selectFrom("problem_lookup").select("method").execute()).toEqual([
      { method: "gempro" },
    ]);
  });

  it("accepted submit of the same problem and code counts as already imported", async () => {
    // Arrange
    const ctx = await setup();
    const dir = tempDir("lubu-submitted-");
    createRepo(dir, [
      {
        subject: "feat: add question watermelon from codeforces",
        date: "2026-11-20T12:00:00-03:00",
        write: { "questions/watermelon/main.cpp": cpp("w") },
      },
    ]);
    const options = {
      repo: dir,
      ref: "HEAD",
      env: hermeticGitEnv(),
      rules: loadImportRules(),
      overrides: [],
      db: ctx.db,
      dataDir: ctx.dataDir,
      clock: fixedClock(NOW),
    };
    await importComp(options);
    await ctx.db.updateTable("attempt").set({ origin: "submit", source_ref: null }).execute();

    // Act
    const report = await importComp(options);

    // Assert
    expect(report.solutions.map((s) => s.status)).toEqual(["present"]);
    expect(await ctx.db.selectFrom("attempt").select("origin").execute()).toEqual([
      { origin: "submit" },
    ]);
  });

  it("attempt recorded by lubu commit with the same problem and code is not duplicated", async () => {
    // Arrange
    const ctx = await setup();
    const sha = sha256Hex(Buffer.from(cpp("186a")));
    const iso = "2026-06-01T15:00:00.000Z";
    await ctx.db
      .insertInto("contest")
      .values({
        id: "atcoder:abc483",
        site: "atcoder",
        name: "abc483",
        created_at: iso,
        updated_at: iso,
      })
      .execute();
    await ctx.db
      .insertInto("problem")
      .values({
        id: "atcoder:abc483_a",
        site: "atcoder",
        code: "abc483_a",
        contest_id: "atcoder:abc483",
        idx: "A",
        created_at: iso,
        updated_at: iso,
      })
      .execute();
    await ctx.db
      .insertInto("attempt")
      .values({
        problem_id: "atcoder:abc483_a",
        origin: "commit",
        verdict: "AC",
        submitted_at: iso,
        submitted_at_precision: "day",
        code_sha256: sha,
        code_path: `code/${sha.slice(0, 2)}/${sha}.cpp`,
        created_at: iso,
      })
      .execute();

    // Act
    const report = await run(ctx);

    // Assert
    expect(report.solutions.find((s) => s.path === "contest/186/a.cpp")?.status).toBe("present");
    const rows = await ctx.db
      .selectFrom("attempt")
      .select("origin")
      .where("problem_id", "=", "atcoder:abc483_a")
      .execute();
    expect(rows).toEqual([{ origin: "commit" }]);
  });

  it("import follows a problem alias written by the judge lookup", async () => {
    // Arrange: what the T04 lookup does after the first import
    const ctx = await setup();
    await run(ctx);
    const local = "local:cf-round-1065-div-3-a";
    const iso = "2026-11-27T00:00:00.000Z";
    await ctx.db
      .insertInto("problem")
      .values({
        id: "cf:2171A",
        site: "cf",
        code: "2171A",
        idx: "A",
        created_at: iso,
        updated_at: iso,
      })
      .execute();
    await ctx.db
      .updateTable("attempt")
      .set({ problem_id: "cf:2171A", identity_confidence: "exact" })
      .where("problem_id", "=", local)
      .execute();
    await ctx.db
      .insertInto("problem_alias")
      .values({ alias: local, problem_id: "cf:2171A", source: "cf-api", created_at: iso })
      .execute();
    await ctx.db.deleteFrom("problem_lookup").where("problem_id", "=", local).execute();
    await ctx.db.deleteFrom("problem").where("id", "=", local).execute();

    // Act
    const report = await run(ctx);

    // Assert
    const a = report.solutions.find((s) => s.path === "contest/57/a.cpp");
    expect([a?.problemId, a?.status]).toEqual(["cf:2171A", "unchanged"]);
    const gone = await ctx.db.selectFrom("problem").select("id").where("id", "=", local).execute();
    expect(gone).toEqual([]);
    const attempts = await ctx.db
      .selectFrom("attempt")
      .select(["problem_id", "identity_confidence"])
      .where("source_ref", "=", "contest/57/a.cpp")
      .execute();
    expect(attempts).toEqual([{ problem_id: "cf:2171A", identity_confidence: "exact" }]);
  });

  it("re-import after an override moves the attempt instead of duplicating it", async () => {
    // Arrange
    const ctx = await setup();
    await run(ctx);
    const before = await ctx.db.selectFrom("attempt").select("id").execute();

    // Act
    const report = await run(ctx, {
      overrides: [override({ path: "contest/5", contest: "cf:1990" })],
    });

    // Assert
    const moved = report.solutions.filter((s) => s.path.startsWith("contest/5/"));
    expect(moved.map((s) => [s.path, s.problemId, s.status, s.identity.confidence])).toEqual([
      ["contest/5/a/main.cpp", "cf:1990A", "moved", "exact"],
      ["contest/5/b/main.cpp", "cf:1990B", "moved", "exact"],
    ]);
    expect(await ctx.db.selectFrom("attempt").select("id").execute()).toHaveLength(before.length);
    const attempt = await ctx.db
      .selectFrom("attempt")
      .select(["problem_id", "identity_confidence"])
      .where("source_ref", "=", "contest/5/a/main.cpp")
      .execute();
    expect(attempt).toEqual([{ problem_id: "cf:1990A", identity_confidence: "exact" }]);
    const stale = await ctx.db
      .selectFrom("problem")
      .select("id")
      .where("id", "like", "local:cf-fifth-contest-%")
      .execute();
    expect(stale).toEqual([]);
    expect(report.removedProvisional).toBe(2);
  });

  it("import keeps an orphan provisional problem that has a recall", async () => {
    // Arrange
    const ctx = await setup();
    await run(ctx);
    const local = await ctx.db
      .selectFrom("attempt")
      .select("problem_id")
      .where("source_ref", "=", "contest/5/a/main.cpp")
      .executeTakeFirstOrThrow();
    await seedRecall(ctx.db, local.problem_id);

    // Act: both problems of the contest lose their only attempt
    const report = await run(ctx, {
      overrides: [override({ path: "contest/5", contest: "cf:1990" })],
    });

    // Assert
    const left = await ctx.db
      .selectFrom("problem")
      .select("id")
      .where("id", "like", "local:cf-fifth-contest-%")
      .execute();
    expect(left).toEqual([{ id: local.problem_id }]);
    expect(report.removedProvisional).toBe(1);
    const broken = await sql`select * from pragma_foreign_key_check`.execute(ctx.db);
    expect(broken.rows).toEqual([]);
  });

  it("import excludes a source outside every layout as no-layout", async () => {
    // Arrange
    const ctx = await setup();
    const other = tempDir("lubu-comp-other-");
    createRepo(other, [
      {
        subject: "add: question x from cses",
        date: "2025-01-01T12:00:00-03:00",
        write: { "notes/x.cpp": cpp("note"), "questions/x/main.cpp": cpp("x") },
      },
    ]);

    // Act
    const report = await importComp({
      repo: other,
      ref: "HEAD",
      env: hermeticGitEnv(),
      rules: loadImportRules(),
      overrides: [],
      db: ctx.db,
      dataDir: ctx.dataDir,
      clock: fixedClock(NOW),
    });

    // Assert
    expect(report.excluded.map((e) => [e.path, e.rule])).toEqual([["notes/x.cpp", "no-layout"]]);
    expect(report.solutions.map((s) => s.path)).toEqual(["questions/x/main.cpp"]);
  });

  it("override ignores a folder and re-includes an excluded file but never a third party one", async () => {
    // Arrange
    const ctx = await setup();
    const overrides = [
      override({ path: "questions/multisets", ignore: true, reason: "not mine" }),
      override({ path: "questions/stub_thing/main.cpp", problem: "cses:1234" }),
      override({ path: "contest/10", contest: "cf:2000" }),
      override({ path: "contest/5/b/oldmain.cpp", problem: "cf:1990B" }),
      override({ path: "refs/book/heap.cpp", problem: "cf:1A" }),
    ];

    // Act
    const report = await run(ctx, { overrides });

    // Assert
    const solutions = byPath(report);
    expect(solutions["questions/multisets/a.cpp"]).toBeUndefined();
    expect(solutions["questions/stub_thing/main.cpp"]).toEqual(["cses:1234", "exact"]);
    expect(solutions["contest/10/a/main.cpp"]).toEqual(["cf:2000A", "exact"]);
    expect(solutions["contest/5/b/oldmain.cpp"]).toEqual(["cf:1990B", "exact"]);
    expect(solutions["refs/book/heap.cpp"]).toBeUndefined();
    const rules = Object.fromEntries(report.excluded.map((e) => [e.path, e.rule]));
    expect(rules["questions/multisets/a.cpp"]).toBe("override");
    expect(rules["refs/book/heap.cpp"]).toBe("root refs/");
  });

  it("comp importer given an L8 contest with writeup and draw imports exact problems", async () => {
    // Arrange
    const ctx = await setup();
    const other = tempDir("lubu-comp-l8-");
    createRepo(other, [
      {
        subject: "feat: add contest start268b from codechef",
        date: "2026-12-09T20:00:00-03:00",
        write: {
          "contest/codechef/START268B/INCMEX.cpp":
            "#include <iostream>\nint main(){std::cout<<1;}\n",
          "contest/codechef/START268B/writeup.md": "---\nvideo: https://example.org/v/1\n---\n",
          "contest/codechef/START268B/notes.draw": "diagram",
        },
      },
    ]);

    // Act
    const report = await importComp({
      repo: other,
      ref: "HEAD",
      env: hermeticGitEnv(),
      rules: loadImportRules(),
      overrides: [],
      db: ctx.db,
      dataDir: ctx.dataDir,
      clock: fixedClock(NOW),
    });

    // Assert
    expect(byPath(report)).toEqual({
      "contest/codechef/START268B/INCMEX.cpp": ["codechef:INCMEX", "exact"],
    });
    expect(report.excluded).toEqual([]);
  });
});
