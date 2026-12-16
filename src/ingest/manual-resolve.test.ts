import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Kysely } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  attemptRows,
  cleanup,
  memoryDb,
  SEED_STAMP,
  seedAttempt,
  seedCompletedItem,
  seedProblem,
} from "../../tests/fixtures/capture.ts";
import {
  createCompFixture,
  hermeticGitEnv,
  MASS_COMMIT_SUBJECT,
} from "../../tests/fixtures/comp-repo.ts";
import { fixedClock } from "../core/clock.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import { importComp } from "./comp-import.ts";
import { loadImportRules } from "./config.ts";
import { manualResolve, ManualResolveError } from "./manual-resolve.ts";

afterEach(cleanup);

const LOCAL = "local:cf-round-1-a";
const TARGET = "cf:1A";
const NOW = "2026-12-16T12:00:00.000Z";
const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);

const resolve = (db: Kysely<Database>, target = TARGET, dryRun = false, local = LOCAL) =>
  manualResolve(db, local, target, { now: NOW, dryRun });

/** A database with the provisional problem, its lookup and the real problem. */
async function provisionalDb(withTarget = true): Promise<Kysely<Database>> {
  const db = await memoryDb();
  await seedProblem(db, LOCAL);
  if (withTarget) await seedProblem(db, TARGET);
  await db
    .insertInto("problem_lookup")
    .values({
      problem_id: LOCAL,
      source: "comp",
      site: "cf",
      method: "cf-round",
      created_at: SEED_STAMP,
    })
    .execute();
  return db;
}

async function seedLabel(db: Kysely<Database>, problem: string, node: string): Promise<void> {
  await db
    .insertInto("problem_label")
    .values({
      problem_id: problem,
      node_id: node,
      role: "primary",
      confidence: 1,
      source: "manual",
      taxonomy_version: 1,
      created_at: SEED_STAMP,
    })
    .execute();
}

/** Every row of the tables a resolution can touch. */
async function snapshot(db: Kysely<Database>): Promise<unknown[]> {
  return [
    await db.selectFrom("problem").selectAll().orderBy("id").execute(),
    await db.selectFrom("problem_lookup").selectAll().orderBy("problem_id").execute(),
    await db.selectFrom("problem_alias").selectAll().orderBy("alias").execute(),
    await db.selectFrom("problem_label").selectAll().orderBy("id").execute(),
    await db.selectFrom("plan_item").selectAll().orderBy("id").execute(),
    await db.selectFrom("contest").selectAll().orderBy("id").execute(),
    await attemptRows(db),
  ];
}

async function seedCatalog(
  db: Kysely<Database>,
  fields: { code?: string; contest: string | null; idx: string; name: string },
): Promise<void> {
  await db
    .insertInto("catalog_problem")
    .values({
      site: "cf",
      code: fields.code ?? "2B",
      contest_id: fields.contest,
      idx: fields.idx,
      name: fields.name,
      rating: 800,
      updated_at: SEED_STAMP,
    })
    .execute();
}

describe("manualResolve moves what points at the provisional problem", () => {
  it("manualResolve moves attempts, labels and plan items to the target and records the lubu-fix alias", async () => {
    // Arrange
    const db = await provisionalDb();
    const attempt = await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA_A });
    await seedLabel(db, LOCAL, "sub-dp");
    await seedCompletedItem(db, LOCAL, attempt);
    await db
      .insertInto("problem_alias")
      .values({ alias: "local:older", problem_id: LOCAL, source: "comp", created_at: SEED_STAMP })
      .execute();

    // Act
    await resolve(db);

    // Assert
    const attempts = await db.selectFrom("attempt").select(["id", "problem_id"]).execute();
    expect(attempts).toEqual([{ id: attempt, problem_id: TARGET }]);
    const labels = await db.selectFrom("problem_label").select("problem_id").execute();
    expect(labels).toEqual([{ problem_id: TARGET }]);
    const items = await db.selectFrom("plan_item").select("problem_id").execute();
    expect(items).toEqual([{ problem_id: TARGET }]);
    const aliases = await db
      .selectFrom("problem_alias")
      .select(["alias", "problem_id", "source", "created_at"])
      .orderBy("alias")
      .execute();
    expect(aliases).toEqual([
      { alias: LOCAL, problem_id: TARGET, source: "lubu-fix", created_at: NOW },
      { alias: "local:older", problem_id: TARGET, source: "comp", created_at: SEED_STAMP },
    ]);
  });

  it("manualResolve raises the identity confidence of the moved attempts to exact", async () => {
    // Arrange
    const db = await provisionalDb();
    await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA_A });
    await db.updateTable("attempt").set({ identity_confidence: "heuristic" }).execute();

    // Act
    await resolve(db);

    // Assert
    const rows = await db.selectFrom("attempt").select("identity_confidence").execute();
    expect(rows).toEqual([{ identity_confidence: "exact" }]);
  });

  it("manualResolve deletes the provisional problem and its lookup", async () => {
    // Arrange
    const db = await provisionalDb();

    // Act
    await resolve(db);

    // Assert
    expect(await db.selectFrom("problem").select("id").execute()).toEqual([{ id: TARGET }]);
    expect(await db.selectFrom("problem_lookup").select("problem_id").execute()).toEqual([]);
  });

  it("manualResolve counts what moved and what merged into a copy the target already has", async () => {
    // Arrange
    const db = await provisionalDb();
    await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA_A });
    await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA_B });
    await seedAttempt(db, { problem: LOCAL, origin: "submit", verdict: "WA" });
    await seedAttempt(db, { problem: TARGET, origin: "commit", sha: SHA_A });
    await seedLabel(db, LOCAL, "sub-dp");
    await seedLabel(db, LOCAL, "sub-graph");
    await seedLabel(db, TARGET, "sub-dp");
    const kept = await seedAttempt(db, { problem: LOCAL, origin: "submit", verdict: "AC" });
    await seedCompletedItem(db, LOCAL, kept);
    await db
      .insertInto("problem_alias")
      .values({ alias: "local:older", problem_id: LOCAL, source: "comp", created_at: SEED_STAMP })
      .execute();

    // Act
    const report = await resolve(db);

    // Assert
    expect(report).toEqual({
      local: LOCAL,
      target: TARGET,
      created: null,
      attemptsMoved: 3,
      attemptsMerged: 1,
      labelsMoved: 1,
      labelsDropped: 1,
      planItems: 1,
      aliases: 1,
    });
  });
});

describe("manualResolve creates a target missing from the database", () => {
  it("manualResolve given a target missing from the database creates it from catalog_problem", async () => {
    // Arrange
    const db = await provisionalDb(false);
    await db
      .insertInto("contest")
      .values({ id: "cf:2", site: "cf", name: "Round 2", created_at: NOW, updated_at: NOW })
      .execute();
    await seedCatalog(db, { contest: "cf:2", idx: "B", name: "Water" });

    // Act
    const report = await resolve(db, "cf:2B");

    // Assert
    expect(report.created).toBe("catalog");
    const row = await db
      .selectFrom("problem")
      .select(["id", "site", "code", "contest_id", "idx", "name", "metadata_source"])
      .where("id", "=", "cf:2B")
      .executeTakeFirst();
    expect(row).toEqual({
      id: "cf:2B",
      site: "cf",
      code: "2B",
      contest_id: "cf:2",
      idx: "B",
      name: "Water",
      metadata_source: "catalog",
    });
  });

  it("manualResolve given a catalog contest that is not in the database leaves the contest out", async () => {
    // Arrange
    const db = await provisionalDb(false);
    await seedCatalog(db, { contest: "cf:2", idx: "B", name: "Water" });

    // Act
    await resolve(db, "cf:2B");

    // Assert
    const row = await db
      .selectFrom("problem")
      .select(["contest_id", "name"])
      .where("id", "=", "cf:2B")
      .executeTakeFirst();
    expect(row).toEqual({ contest_id: null, name: "Water" });
    expect(await db.selectFrom("contest").select("id").execute()).toEqual([]);
  });

  it("manualResolve given a target missing from the catalog creates it with the minimal data of the id", async () => {
    // Arrange
    const db = await provisionalDb(false);

    // Act
    const report = await resolve(db, "cses:1068");

    // Assert
    expect(report.created).toBe("minimal");
    const row = await db
      .selectFrom("problem")
      .select(["site", "code", "contest_id", "name", "metadata_source"])
      .where("id", "=", "cses:1068")
      .executeTakeFirst();
    expect(row).toEqual({
      site: "cses",
      code: "1068",
      contest_id: null,
      name: null,
      metadata_source: "lubu",
    });
  });

  it("manualResolve given an existing target does not change it", async () => {
    // Arrange
    const db = await provisionalDb();
    await db
      .updateTable("problem")
      .set({ name: "Theatre Square" })
      .where("id", "=", TARGET)
      .execute();
    await seedCatalog(db, { code: "1A", contest: null, idx: "A", name: "Other" });
    const before = await db.selectFrom("problem").selectAll().where("id", "=", TARGET).execute();

    // Act
    const report = await resolve(db);

    // Assert
    expect(report.created).toBeNull();
    const after = await db.selectFrom("problem").selectAll().where("id", "=", TARGET).execute();
    expect(after).toEqual(before);
  });

  it("manualResolve given a URL target reads the id from the link", async () => {
    // Arrange
    const db = await provisionalDb(false);

    // Act
    const report = await resolve(db, "https://codeforces.com/contest/2154/problem/B");

    // Assert
    expect(report.target).toBe("cf:2154B");
    const ids = await db.selectFrom("problem").select("id").execute();
    expect(ids).toEqual([{ id: "cf:2154B" }]);
  });

  it("manualResolve given an alias as target resolves to the problem it points to", async () => {
    // Arrange
    const db = await provisionalDb();
    await db
      .insertInto("problem_alias")
      .values({ alias: "cf:1A-old", problem_id: TARGET, source: "comp", created_at: SEED_STAMP })
      .execute();

    // Act
    const report = await resolve(db, "cf:1A-old");

    // Assert
    expect(report.target).toBe(TARGET);
    expect(report.created).toBeNull();
    const ids = await db.selectFrom("problem").select("id").execute();
    expect(ids).toEqual([{ id: TARGET }]);
  });
});

describe("manualResolve refuses what it cannot resolve and changes nothing", () => {
  async function refused(
    db: Kysely<Database>,
    target: string,
    local = LOCAL,
  ): Promise<ManualResolveError> {
    const before = await snapshot(db);
    const error = await resolve(db, target, false, local).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ManualResolveError);
    expect(await snapshot(db)).toEqual(before);
    return error as ManualResolveError;
  }

  it("manualResolve given an id that is not local: fails and changes nothing", async () => {
    // Arrange
    const db = await provisionalDb();

    // Act
    const error = await refused(db, "cf:2B", TARGET);

    // Assert
    expect(error.message).toContain("cf:1A");
    expect(error.message).toContain("local:");
  });

  it("manualResolve given an unknown provisional fails and changes nothing", async () => {
    // Arrange
    const db = await provisionalDb();

    // Act
    const error = await refused(db, TARGET, "local:nothing-here");

    // Assert
    expect(error.message).toContain("local:nothing-here");
    expect(error.message).toContain("no such problem");
  });

  it("manualResolve given an already resolved provisional names the problem it became and changes nothing", async () => {
    // Arrange
    const db = await provisionalDb();
    await db
      .insertInto("problem_alias")
      .values({
        alias: "local:done",
        problem_id: TARGET,
        source: "lubu-fix",
        created_at: SEED_STAMP,
      })
      .execute();

    // Act
    const error = await refused(db, "cf:2B", "local:done");

    // Assert
    expect(error.message).toContain("local:done");
    expect(error.message).toContain("already resolved");
    expect(error.message).toContain(TARGET);
  });

  it("manualResolve given a local problem without a lookup fails and changes nothing", async () => {
    // Arrange
    const db = await provisionalDb();
    await seedProblem(db, "local:notes");

    // Act
    const error = await refused(db, TARGET, "local:notes");

    // Assert
    expect(error.message).toContain("local:notes");
    expect(error.message).toContain("lubu fix list");
  });

  it.each(["", "nonsense", "B", "local:other", "cf:"])(
    "manualResolve given an invalid target (%j) fails and changes nothing",
    async (target) => {
      // Arrange
      const db = await provisionalDb();
      await seedProblem(db, "local:other");

      // Act
      const error = await refused(db, target);

      // Assert
      expect(error.message).toContain("target");
    },
  );

  it("manualResolve given a local: target says a provisional cannot be the target", async () => {
    // Arrange
    const db = await provisionalDb();

    // Act
    const error = await refused(db, "local:other");

    // Assert
    expect(error.message).toContain("local:other");
    expect(error.message).toContain("provisional");
  });
});

describe("manualResolve --dry-run", () => {
  it("manualResolve with dryRun reports the same counts as the real run and writes nothing", async () => {
    // Arrange
    const seed = async () => {
      const db = await provisionalDb(false);
      await seedCatalog(db, { code: "1A", contest: null, idx: "A", name: "Water" });
      await seedAttempt(db, { problem: LOCAL, origin: "comp", sha: SHA_A });
      await seedLabel(db, LOCAL, "sub-dp");
      return db;
    };
    const dry = await seed();
    const real = await seed();
    const before = await snapshot(dry);

    // Act
    const planned = await resolve(dry, TARGET, true);
    const done = await resolve(real, TARGET, false);

    // Assert
    expect(planned).toEqual(done);
    expect(planned.created).toBe("catalog");
    expect(planned.attemptsMoved).toBe(1);
    expect(await snapshot(dry)).toEqual(before);
    expect(await snapshot(real)).not.toEqual(before);
  });

  it("manualResolve with dryRun still refuses what the real run refuses", async () => {
    // Arrange
    const db = await provisionalDb();

    // Act
    const error = await resolve(db, "local:other", true).then(
      () => null,
      (e: unknown) => e,
    );

    // Assert
    expect(error).toBeInstanceOf(ManualResolveError);
  });
});

describe("manualResolve and the comp import", () => {
  let repo = "";
  let massCommit = "";

  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), "lubu-comp-"));
    ({ massCommit } = createCompFixture(repo));
  });

  afterAll(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  it("import after manualResolve does not recreate the provisional problem", async () => {
    // Arrange
    const db = openDatabase(":memory:");
    const dataDir = mkdtempSync(join(tmpdir(), "lubu-data-"));
    try {
      await migrateToLatest(db);
      const rules = loadImportRules();
      const options = {
        repo,
        ref: "HEAD",
        env: hermeticGitEnv(),
        rules: {
          ...rules,
          exclude: [
            ...rules.exclude,
            {
              kind: "commit" as const,
              value: massCommit,
              subject: MASS_COMMIT_SUBJECT,
              reason: "mass commit",
              examples: [],
            },
          ],
        },
        overrides: [],
        db,
        dataDir,
        clock: fixedClock(Date.UTC(2026, 10, 26, 12)),
      };
      await importComp(options);
      const local = "local:cf-round-1065-div-3-a";
      const attemptsBefore = await db.selectFrom("attempt").select("id").execute();

      // Act
      await manualResolve(db, local, "cf:2171A", { now: NOW, dryRun: false });
      await importComp(options);

      // Assert
      const gone = await db.selectFrom("problem").select("id").where("id", "=", local).execute();
      expect(gone).toEqual([]);
      expect(
        await db
          .selectFrom("problem_lookup")
          .select("problem_id")
          .where("problem_id", "=", local)
          .execute(),
      ).toEqual([]);
      const attempts = await db
        .selectFrom("attempt")
        .select(["problem_id", "identity_confidence"])
        .where("source_ref", "=", "contest/57/a.cpp")
        .execute();
      expect(attempts).toEqual([{ problem_id: "cf:2171A", identity_confidence: "exact" }]);
      expect(await db.selectFrom("attempt").select("id").execute()).toHaveLength(
        attemptsBefore.length,
      );
    } finally {
      await db.destroy();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
