import { sql, type Kysely } from "kysely";
import { NO_MIGRATIONS } from "kysely/migration";
import { afterEach, describe, expect, it } from "vitest";
import { createMigrator, migrateToLatest, openDatabase } from "./db.ts";
import { TABLE_COLUMNS, type Database } from "./schema.ts";

const NOW = "2026-11-26T12:00:00.000Z";
const SHA = "a".repeat(64);
const open: Kysely<Database>[] = [];

async function freshDb(): Promise<Kysely<Database>> {
  const db = openDatabase(":memory:");
  open.push(db);
  await migrateToLatest(db);
  return db;
}

afterEach(async () => {
  for (const db of open.splice(0)) await db.destroy();
});

async function tables(db: Kysely<Database>): Promise<string[]> {
  const rows = await sql<{ name: string }>`
    select name from sqlite_master
    where type = 'table' and name not like 'sqlite_%' and name not like 'kysely_%'
    order by name`.execute(db);
  return rows.rows.map((r) => r.name);
}

async function seedProblem(db: Kysely<Database>): Promise<void> {
  await db
    .insertInto("contest")
    .values({
      id: "cf:2154",
      site: "cf",
      name: "Round",
      kind: "contest",
      created_at: NOW,
      updated_at: NOW,
    })
    .execute();
  await db
    .insertInto("problem")
    .values({
      id: "cf:2154B",
      site: "cf",
      code: "2154B",
      contest_id: "cf:2154",
      idx: "B",
      created_at: NOW,
      updated_at: NOW,
    })
    .execute();
}

interface AttemptOverrides {
  origin?: string;
  verdict?: string;
  code_sha256?: string | null;
  code_path?: string | null;
  external_id?: string | null;
}

function attempt(extra: AttemptOverrides = {}) {
  return {
    problem_id: "cf:2154B",
    origin: "comp",
    verdict: "AC",
    verdict_presumed: 1,
    submitted_at: NOW,
    submitted_at_precision: "upper-bound",
    code_sha256: SHA,
    code_path: `code/aa/${SHA}.cpp`,
    identity_confidence: "exact",
    created_at: NOW,
    ...extra,
  };
}

describe("database migrations", () => {
  it("migrating up creates every table with the declared columns", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    const names = await tables(db);
    const columns: Record<string, string[]> = {};
    for (const table of names) {
      const info = await sql<{
        name: string;
      }>`select name from pragma_table_info(${table})`.execute(db);
      columns[table] = info.rows.map((r) => r.name).sort();
    }

    // Assert
    const declared = Object.fromEntries(
      Object.entries(TABLE_COLUMNS).map(([t, cols]) => [t, [...cols].sort()]),
    );
    expect(names).toEqual(Object.keys(TABLE_COLUMNS).sort());
    expect(columns).toEqual(declared);
  });

  it("migrating down removes every table", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    const { error } = await createMigrator(db).migrateTo(NO_MIGRATIONS);

    // Assert
    expect(error).toBeUndefined();
    expect(await tables(db)).toEqual([]);
  });

  it("foreign keys are enforced", async () => {
    // Arrange
    const db = await freshDb();

    // Act
    const insert = db
      .insertInto("problem")
      .values({
        id: "cf:1A",
        site: "cf",
        code: "1A",
        contest_id: "cf:1",
        created_at: NOW,
        updated_at: NOW,
      })
      .execute();

    // Assert
    await expect(insert).rejects.toThrow(/FOREIGN KEY/);
  });

  it("attempt with an unknown verdict is rejected", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);

    // Act
    const insert = db
      .insertInto("attempt")
      .values(attempt({ verdict: "OK" }))
      .execute();

    // Assert
    await expect(insert).rejects.toThrow(/CHECK/);
  });

  it("attempt with a hash but no path is rejected", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);

    // Act
    const insert = db
      .insertInto("attempt")
      .values(attempt({ code_path: null }))
      .execute();

    // Assert
    await expect(insert).rejects.toThrow(/CHECK/);
  });

  it("comp attempt with the same problem and code hash is rejected", async () => {
    // Arrange: comp and commit deduplicate each other; submit may repeat code
    const db = await freshDb();
    await seedProblem(db);
    await db.insertInto("attempt").values(attempt()).execute();
    await db
      .insertInto("attempt")
      .values(attempt({ origin: "submit", verdict: "TLE" }))
      .execute();
    await db
      .insertInto("attempt")
      .values(attempt({ origin: "submit", verdict: "AC" }))
      .execute();

    // Act
    const again = db
      .insertInto("attempt")
      .values(attempt({ origin: "commit" }))
      .execute();

    // Assert
    await expect(again).rejects.toThrow(/UNIQUE/);
  });

  it("external submission imported twice is rejected", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const cf = attempt({
      origin: "cf-api",
      verdict: "WA",
      code_sha256: null,
      code_path: null,
      external_id: "345",
    });
    await db.insertInto("attempt").values(cf).execute();

    // Act
    const again = db.insertInto("attempt").values(cf).execute();

    // Assert
    await expect(again).rejects.toThrow(/UNIQUE/);
  });

  it("agent label without an agent run is rejected", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const label = {
      problem_id: "cf:2154B",
      node_id: "dijkstra",
      role: "primary",
      confidence: 0.8,
      taxonomy_version: 1,
      created_at: NOW,
    };
    const run = await db
      .insertInto("agent_run")
      .values({
        agent: "claude",
        model: "sonnet",
        prompt_id: "classify",
        prompt_version: 1,
        input_sha256: SHA,
        status: "ok",
        output_json: "{}",
        started_at: NOW,
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    // Act
    const withoutRun = db
      .insertInto("problem_label")
      .values({ ...label, source: "agent" })
      .execute();
    const manualWithRun = db
      .insertInto("problem_label")
      .values({ ...label, source: "manual", agent_run_id: run.id })
      .execute();
    await db
      .insertInto("problem_label")
      .values({ ...label, source: "agent", agent_run_id: run.id })
      .execute();

    // Assert
    await expect(withoutRun).rejects.toThrow(/CHECK/);
    await expect(manualWithRun).rejects.toThrow(/CHECK/);
  });

  it("label confidence outside (0, 1] is rejected", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const label = (confidence: number, node_id: string) => ({
      problem_id: "cf:2154B",
      node_id,
      role: "secondary",
      confidence,
      source: "judge-tag",
      taxonomy_version: 1,
      created_at: NOW,
    });

    // Act
    const zero = db.insertInto("problem_label").values(label(0, "dp")).execute();
    const big = db.insertInto("problem_label").values(label(1.5, "greedy")).execute();
    await db.insertInto("problem_label").values(label(1, "graphs")).execute();

    // Assert
    await expect(zero).rejects.toThrow(/CHECK/);
    await expect(big).rejects.toThrow(/CHECK/);
  });

  it("problem lookup only accepts a provisional local problem", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    await db
      .insertInto("problem")
      .values({
        id: "local:cf-round-1065-div-3-a",
        site: "local",
        code: "cf-round-1065-div-3-a",
        idx: "A",
        metadata_source: "comp",
        created_at: NOW,
        updated_at: NOW,
      })
      .execute();
    const lookup = (problem_id: string) => ({
      problem_id,
      source: "comp",
      site: "cf",
      method: "cf-round",
      contest_name: "codeforces round 1065 div.3",
      division: "3",
      idx: "A",
      name: null,
      created_at: NOW,
    });

    // Act
    await db.insertInto("problem_lookup").values(lookup("local:cf-round-1065-div-3-a")).execute();
    const real = db.insertInto("problem_lookup").values(lookup("cf:2154B")).execute();
    const missing = db.insertInto("problem_lookup").values(lookup("local:nope")).execute();

    // Assert
    await expect(real).rejects.toThrow(/CHECK/);
    await expect(missing).rejects.toThrow(/FOREIGN KEY/);
  });

  it("problem alias to a missing problem or to itself is rejected", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const alias = (from: string, to: string) => ({
      alias: from,
      problem_id: to,
      source: "cf-api",
      created_at: NOW,
    });

    // Act
    await db.insertInto("problem_alias").values(alias("local:cf-x-b", "cf:2154B")).execute();
    const missing = db.insertInto("problem_alias").values(alias("local:y", "cf:1A")).execute();
    const self = db.insertInto("problem_alias").values(alias("cf:2154B", "cf:2154B")).execute();
    const twice = db
      .insertInto("problem_alias")
      .values(alias("local:cf-x-b", "cf:2154B"))
      .execute();

    // Assert
    await expect(missing).rejects.toThrow(/FOREIGN KEY/);
    await expect(self).rejects.toThrow(/CHECK/);
    await expect(twice).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
  });

  it("agent run item needs a run, a known status and one row per run and problem", async () => {
    // Arrange
    const db = await freshDb();
    const run = await db
      .insertInto("agent_run")
      .values({
        agent: "agy",
        model: "m",
        prompt_id: "classify-problem",
        prompt_version: 1,
        input_sha256: SHA,
        status: "ok",
        output_json: "{}",
        started_at: NOW,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const item = (fields: Record<string, unknown>) => ({
      agent_run_id: run.id,
      problem_id: "local:gone",
      input_sha256: SHA,
      status: "ok",
      error: null,
      ...fields,
    });

    // Act
    await db.insertInto("agent_run_item").values(item({})).execute();
    const twice = db.insertInto("agent_run_item").values(item({})).execute();
    const noRun = db
      .insertInto("agent_run_item")
      .values(item({ agent_run_id: 999 }))
      .execute();
    const badStatus = db
      .insertInto("agent_run_item")
      .values(item({ problem_id: "cf:1A", status: "maybe" }))
      .execute();
    const badHash = db
      .insertInto("agent_run_item")
      .values(item({ problem_id: "cf:1B", input_sha256: "xyz" }))
      .execute();

    // Assert
    await expect(twice).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
    await expect(noRun).rejects.toThrow(/FOREIGN KEY/);
    await expect(badStatus).rejects.toThrow(/CHECK/);
    await expect(badHash).rejects.toThrow(/CHECK/);
  });

  it("catalog problem keeps one row per site and code with valid counts and tags", async () => {
    // Arrange
    const db = await freshDb();
    const row = (fields: Record<string, unknown>) => ({
      site: "cf",
      code: "2154B",
      contest_id: "cf:2154",
      idx: "B",
      name: "B",
      rating: 1500,
      solved_count: 100,
      category: null,
      tags_json: "[]",
      updated_at: NOW,
      ...fields,
    });

    // Act
    await db.insertInto("catalog_problem").values(row({})).execute();
    const twice = db.insertInto("catalog_problem").values(row({})).execute();
    const negative = db
      .insertInto("catalog_problem")
      .values(row({ code: "1A", solved_count: -1 }))
      .execute();
    const notList = db
      .insertInto("catalog_problem")
      .values(row({ code: "1B", tags_json: '{"a":1}' }))
      .execute();
    const notJson = db
      .insertInto("catalog_problem")
      .values(row({ code: "1C", tags_json: "nope" }))
      .execute();

    // Assert
    await expect(twice).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
    await expect(negative).rejects.toThrow(/CHECK/);
    await expect(notList).rejects.toThrow(/CHECK/);
    await expect(notJson).rejects.toThrow(/CHECK|JSON/);
  });

  it("difficulty estimate enforces rating, confidence and foreign keys", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const run = await db
      .insertInto("agent_run")
      .values({
        agent: "agy",
        model: "m",
        prompt_id: "estimate-difficulty",
        prompt_version: 1,
        input_sha256: SHA,
        status: "ok",
        output_json: "{}",
        started_at: NOW,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const row = (fields: Record<string, unknown>) => ({
      problem_id: "cf:2154B",
      rating: 1500,
      confidence: 0.8,
      agent_run_id: run.id,
      created_at: NOW,
      ...fields,
    });

    // Act
    await db.insertInto("difficulty_estimate").values(row({})).execute();
    const low = db
      .insertInto("difficulty_estimate")
      .values(row({ rating: 700 }))
      .execute();
    const high = db
      .insertInto("difficulty_estimate")
      .values(row({ rating: 3600 }))
      .execute();
    const notHundred = db
      .insertInto("difficulty_estimate")
      .values(row({ rating: 1550 }))
      .execute();
    const zeroConf = db
      .insertInto("difficulty_estimate")
      .values(row({ confidence: 0 }))
      .execute();
    const highConf = db
      .insertInto("difficulty_estimate")
      .values(row({ confidence: 1.5 }))
      .execute();
    const noProblem = db
      .insertInto("difficulty_estimate")
      .values(row({ problem_id: "cf:9999Z" }))
      .execute();
    const noRun = db
      .insertInto("difficulty_estimate")
      .values(row({ agent_run_id: 999 }))
      .execute();

    // Assert
    await expect(low).rejects.toThrow(/CHECK/);
    await expect(high).rejects.toThrow(/CHECK/);
    await expect(notHundred).rejects.toThrow(/CHECK/);
    await expect(zeroConf).rejects.toThrow(/CHECK/);
    await expect(highConf).rejects.toThrow(/CHECK/);
    await expect(noProblem).rejects.toThrow(/FOREIGN KEY/);
    await expect(noRun).rejects.toThrow(/FOREIGN KEY/);

    // Deleting a resolved provisional problem cascades cleanly.
    await db.deleteFrom("problem").where("id", "=", "cf:2154B").execute();
    expect(await db.selectFrom("difficulty_estimate").selectAll().execute()).toEqual([]);
  });

  it("attempt cause needs an attempt, a known role and exactly one of node and code", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const { id } = await db
      .insertInto("attempt")
      .values(attempt({ origin: "submit", verdict: "WA" }))
      .returning("id")
      .executeTakeFirstOrThrow();
    const insert = (fields: Record<string, unknown>) =>
      db
        .insertInto("attempt_cause")
        .values({
          attempt_id: id,
          role: "failure",
          node_id: null,
          code: null,
          note: null,
          created_at: NOW,
          ...fields,
        })
        .execute();

    // Act: the same answer twice is two rows
    for (const code of ["misread", "wrong-idea", "implementation", "unknown", "unknown"]) {
      await insert({ code });
    }
    await insert({ role: "fix", node_id: "pit-overflow", note: "long long" });

    // Assert
    await expect(insert({})).rejects.toThrow(/CHECK/);
    await expect(insert({ node_id: "pit-overflow", code: "misread" })).rejects.toThrow(/CHECK/);
    await expect(insert({ code: "tired" })).rejects.toThrow(/CHECK/);
    await expect(insert({ node_id: "dijkstra" })).rejects.toThrow(/CHECK/);
    await expect(insert({ role: "guess", code: "misread" })).rejects.toThrow(/CHECK/);
    await expect(insert({ attempt_id: 999, code: "misread" })).rejects.toThrow(/FOREIGN KEY/);
    expect(await db.selectFrom("attempt_cause").select("id").execute()).toHaveLength(6);
  });

  it("problem recall needs a problem, a known result and an existing plan item", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const item = await db
      .insertInto("plan_item")
      .values({
        kind: "review",
        problem_id: "cf:2154B",
        reason: "r",
        generator_version: 1,
        created_at: NOW,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const insert = (fields: Record<string, unknown>) =>
      db
        .insertInto("problem_recall")
        .values({
          problem_id: "cf:2154B",
          plan_item_id: null,
          result: "remembered",
          note: null,
          created_at: NOW,
          ...fields,
        })
        .execute();

    // Act
    await insert({});
    await insert({ result: "forgot", plan_item_id: item.id, note: "the invariant" });

    // Assert
    await expect(insert({ result: "maybe" })).rejects.toThrow(/CHECK/);
    await expect(insert({ problem_id: "cf:9999Z" })).rejects.toThrow(/FOREIGN KEY/);
    await expect(insert({ plan_item_id: 999 })).rejects.toThrow(/FOREIGN KEY/);
    expect(await db.selectFrom("problem_recall").select("id").execute()).toHaveLength(2);
  });

  it("review migration given a database with data goes down and up again keeping the old tables", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const { id } = await db
      .insertInto("attempt")
      .values(attempt())
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("attempt_cause")
      .values({ attempt_id: id, role: "failure", code: "misread", created_at: NOW })
      .execute();
    await db
      .insertInto("problem_recall")
      .values({ problem_id: "cf:2154B", result: "forgot", created_at: NOW })
      .execute();
    const before = await db.selectFrom("attempt").selectAll().execute();

    // Act
    const down = await createMigrator(db).migrateTo("0006-capture");
    const without = await tables(db);
    const up = await migrateToLatest(db);

    // Assert
    expect(down.error).toBeUndefined();
    expect(without).not.toContain("attempt_cause");
    expect(without).not.toContain("problem_recall");
    expect(up).toEqual(["0007-review", "0008-peer-benchmark"]);
    expect(await db.selectFrom("attempt").selectAll().execute()).toEqual(before);
    expect(await db.selectFrom("attempt_cause").selectAll().execute()).toEqual([]);
    expect(await db.selectFrom("problem_recall").selectAll().execute()).toEqual([]);
    const broken = await sql`select * from pragma_foreign_key_check`.execute(db);
    expect(broken.rows).toEqual([]);
  });

  it("migration creates contest peer benchmark table with band key", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    const row = (fields: Record<string, unknown> = {}) => ({
      problem_id: "cf:2154B",
      contest_id: "cf:2154",
      band: "peer",
      median_minutes: 18,
      p25_minutes: 12,
      p75_minutes: 27,
      sample_size: 140,
      rating_low: 1800,
      rating_high: 2000,
      source: "cf-api",
      fetched_at: NOW,
      ...fields,
    });

    // Act
    await db.insertInto("contest_peer_benchmark").values(row()).execute();
    await db
      .insertInto("contest_peer_benchmark")
      .values(
        row({
          band: "higher",
          p25_minutes: 8,
          median_minutes: 11,
          p75_minutes: 16,
          sample_size: 65,
          rating_low: 2100,
          rating_high: 2300,
        }),
      )
      .execute();

    // Assert: primary key, domain checks, ordering checks, foreign keys and cascade
    await expect(db.insertInto("contest_peer_benchmark").values(row()).execute()).rejects.toThrow(
      /UNIQUE|PRIMARY KEY/,
    );
    await expect(
      db
        .insertInto("contest_peer_benchmark")
        .values(row({ band: "other" }))
        .execute(),
    ).rejects.toThrow(/CHECK/);
    await expect(
      db
        .insertInto("contest_peer_benchmark")
        .values(row({ band: "higher", problem_id: "cf:9999Z" }))
        .execute(),
    ).rejects.toThrow(/FOREIGN KEY/);
    await expect(
      db
        .insertInto("contest_peer_benchmark")
        .values(row({ band: "higher", contest_id: "cf:9999" }))
        .execute(),
    ).rejects.toThrow(/FOREIGN KEY/);
    await expect(
      db
        .insertInto("contest_peer_benchmark")
        .values(row({ sample_size: 0 }))
        .execute(),
    ).rejects.toThrow(/CHECK/);
    await expect(
      db
        .insertInto("contest_peer_benchmark")
        .values(row({ p25_minutes: 25, median_minutes: 20, p75_minutes: 30 }))
        .execute(),
    ).rejects.toThrow(/CHECK/);
    await expect(
      db
        .insertInto("contest_peer_benchmark")
        .values(row({ rating_low: 2100, rating_high: 1900 }))
        .execute(),
    ).rejects.toThrow(/CHECK/);

    const saved = await db
      .selectFrom("contest_peer_benchmark")
      .selectAll()
      .orderBy("band")
      .execute();
    expect(saved).toHaveLength(2);

    // Deleting the problem cascades cleanly.
    await db.deleteFrom("problem").where("id", "=", "cf:2154B").execute();
    expect(await db.selectFrom("contest_peer_benchmark").selectAll().execute()).toEqual([]);
  });

  it("peer benchmark migration goes down and up again keeping the old tables", async () => {
    // Arrange
    const db = await freshDb();
    await seedProblem(db);
    await db
      .insertInto("contest_peer_benchmark")
      .values({
        problem_id: "cf:2154B",
        contest_id: "cf:2154",
        band: "peer",
        median_minutes: 18,
        p25_minutes: 12,
        p75_minutes: 27,
        sample_size: 20,
        rating_low: 1800,
        rating_high: 2000,
        source: "cf-api",
        fetched_at: NOW,
      })
      .execute();

    // Act
    const down = await createMigrator(db).migrateTo("0007-review");
    const without = await tables(db);
    const up = await migrateToLatest(db);

    // Assert
    expect(down.error).toBeUndefined();
    expect(without).not.toContain("contest_peer_benchmark");
    expect(up).toEqual(["0008-peer-benchmark"]);
    expect(await db.selectFrom("contest_peer_benchmark").selectAll().execute()).toEqual([]);
    const broken = await sql`select * from pragma_foreign_key_check`.execute(db);
    expect(broken.rows).toEqual([]);
  });
});
