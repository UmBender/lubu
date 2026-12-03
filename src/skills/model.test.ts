import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import { fixedClock } from "../core/clock.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { Database } from "../store/schema.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { computeSkills, type SkillReport } from "./model.ts";
import { MODEL_VERSION } from "./params.ts";

const NOW = Date.UTC(2026, 10, 26, 12);
const STAMP = new Date(NOW).toISOString();
const TAXONOMY = loadTaxonomy();
const SHA = "a".repeat(64);

const dbs: Kysely<Database>[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
});

/** Ratings 800..2400 whose solve counts lie exactly on 4000 − 250·ln(s). */
function solvedFor(rating: number): number {
  return Math.round(Math.exp((4000 - rating) / 250));
}

async function seed(): Promise<Kysely<Database>> {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);

  // Codeforces catalog: contest 3000 + k holds the rating 800 + 100k.
  const catalog = [];
  for (let k = 0; k <= 16; k++) {
    const rating = 800 + 100 * k;
    for (const [idx, tags] of [
      ["A", ["shortest paths"]],
      ["B", ["implementation"]],
    ] as const) {
      catalog.push({
        site: "cf",
        code: `${3000 + k}${idx}`,
        contest_id: `cf:${3000 + k}`,
        idx,
        name: `Catalog ${3000 + k}${idx}`,
        rating,
        solved_count: solvedFor(rating),
        category: null,
        tags_json: JSON.stringify(tags),
        updated_at: STAMP,
      });
    }
  }
  // CSES catalog: two sections.
  for (const [code, category, solved] of [
    ["1068", "Introductory Problems", 180000],
    ["1083", "Introductory Problems", 150000],
    ["1621", "Sorting and Searching", 90000],
    ["1640", "Sorting and Searching", 30000],
  ] as const) {
    catalog.push({
      site: "cses",
      code,
      contest_id: null,
      idx: null,
      name: `Task ${code}`,
      rating: null,
      solved_count: solved,
      category,
      tags_json: "[]",
      updated_at: STAMP,
    });
  }
  await db.insertInto("catalog_problem").values(catalog).execute();

  const problems: [string, number | null, string | null][] = [
    ["cf:3010A", 1800, "cf-rating"],
    ["cf:3012A", 2000, "cf-rating"],
    ["cf:3004B", 1200, "cf-rating"],
    ["cf:3007B", 1500, "cf-rating"],
    ["atcoder:abc1_a", 400, "atcoder-difficulty"],
    ["cses:1068", null, null],
    ["gempro:x", null, null],
  ];
  for (const [id, difficulty, scale] of problems) {
    await db
      .insertInto("problem")
      .values({
        id,
        site: id.slice(0, id.indexOf(":")),
        code: id.slice(id.indexOf(":") + 1),
        difficulty,
        difficulty_scale: scale,
        created_at: STAMP,
        updated_at: STAMP,
      })
      .execute();
  }

  const ac = (problem_id: string, submitted_at: string, verdict = "AC") => ({
    problem_id,
    origin: "cf-api",
    verdict,
    submitted_at,
    submitted_at_precision: "exact",
    created_at: STAMP,
  });
  await db
    .insertInto("attempt")
    .values([
      ac("cf:3010A", "2026-10-01T00:00:00.000Z"),
      ac("cf:3012A", "2026-11-01T00:00:00.000Z"),
      ac("cf:3004B", "2026-09-01T00:00:00.000Z"),
      ac("atcoder:abc1_a", "2026-09-01T00:00:00.000Z"),
      ac("cses:1068", "2026-09-01T00:00:00.000Z"),
      ac("gempro:x", "2026-09-01T00:00:00.000Z"),
      ac("cf:3007B", "2026-11-20T00:00:00.000Z", "WA"),
      ac("cf:3007B", "2026-11-21T00:00:00.000Z", "WA"),
    ])
    .execute();
  await db
    .insertInto("attempt")
    .values({
      problem_id: "cf:3004B",
      origin: "comp",
      verdict: "AC",
      verdict_presumed: 1,
      submitted_at: "2026-09-05T00:00:00.000Z",
      submitted_at_precision: "upper-bound",
      code_sha256: SHA,
      code_path: `code/aa/${SHA}.cpp`,
      created_at: STAMP,
    })
    .execute();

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
      started_at: STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const labels: [string, string][] = [
    ["cf:3010A", "dijkstra"],
    ["cf:3012A", "dijkstra"],
    ["cf:3004B", "implementation"],
    ["atcoder:abc1_a", "implementation"],
    ["cses:1068", "implementation"],
    ["gempro:x", "implementation"],
    ["cf:3007B", "dp"],
  ];
  await db
    .insertInto("problem_label")
    .values(
      labels.map(([problem_id, node_id]) => ({
        problem_id,
        node_id,
        role: "primary",
        confidence: 0.9,
        source: "agent",
        agent_run_id: run.id,
        taxonomy_version: TAXONOMY.version,
        created_at: STAMP,
      })),
    )
    .execute();
  return db;
}

function compute(db: Kysely<Database>, dryRun = false): Promise<SkillReport> {
  return computeSkills({ db, taxonomy: TAXONOMY, clock: fixedClock(NOW), dryRun });
}

const node = (report: SkillReport, id: string) => report.nodes.find((n) => n.nodeId === id);

describe("skill model", () => {
  it("skill model counts problems with and without difficulty per site", async () => {
    // Arrange
    const db = await seed();

    // Act
    const report = await compute(db, true);

    // Assert
    expect(report.sites).toEqual([
      { site: "atcoder", rated: 1, unrated: 0 },
      { site: "cf", rated: 4, unrated: 0 },
      { site: "cses", rated: 1, unrated: 0 },
      { site: "gempro", rated: 0, unrated: 1 },
    ]);
    expect(report.global.evidence).toBe(6);
    expect(report.modelVersion).toBe(MODEL_VERSION);
    expect(report.computedAt).toBe(STAMP);
  });

  it("skill model fits the cses difficulty on the codeforces catalog", async () => {
    // Arrange
    const db = await seed();

    // Act
    const report = await compute(db, true);

    // Assert
    expect(report.csesFit?.a).toBeCloseTo(4000, -1);
    expect(report.csesFit?.b).toBeCloseTo(-250, 0);
    expect(report.csesSections.map((s) => s.category)).toEqual([
      "Introductory Problems",
      "Sorting and Searching",
    ]);
    expect(report.csesSections.map((s) => s.tasks)).toEqual([2, 2]);
    expect(report.csesSections[0]?.shift).toBe(0);
    expect(report.csesSections[1]?.shift).toBeLessThan(0);
    expect(report.csesSections[1]?.median).toBeGreaterThan(report.csesSections[0]?.median ?? 0);
    expect(report.missed).toBe(0);
  });

  it("skill model ranks nodes by the difficulty of their results", async () => {
    // Arrange
    const db = await seed();

    // Act
    const report = await compute(db, true);

    // Assert
    const dijkstra = node(report, "dijkstra");
    const implementation = node(report, "implementation");
    const dp = node(report, "dp");
    expect(dijkstra?.value).toBeGreaterThan(implementation?.value ?? Infinity);
    expect(dp?.value).toBeLessThan(report.global.value);
    expect(dijkstra?.evidence).toBe(2);
    expect(dijkstra?.lastEvidenceAt).toBe("2026-11-01T00:00:00.000Z");
    expect(implementation?.evidence).toBe(3);
    expect(node(report, "graphs")?.evidence).toBe(2);
    expect(node(report, "basics")?.evidence).toBe(3);
    expect(node(report, "dijkstra-state-graph")).toBeUndefined();
  });

  it("skill model counts the untried problems of my contests as half failures", async () => {
    // Arrange: contest 3010 has 3010A (solved) and 3010B (never tried);
    // contest 3007 has 3007A (never tried) and 3007B (tried, unsolved).
    const db = await seed();
    const before = await compute(db, true);
    for (const contest of ["cf:3010", "cf:3007"]) {
      await db
        .insertInto("contest")
        .values({ id: contest, site: "cf", name: contest, created_at: STAMP, updated_at: STAMP })
        .execute();
    }
    await db
      .insertInto("participation")
      .values([
        {
          contest_id: "cf:3010",
          mode: "live",
          started_at: "2026-08-01T00:00:00.000Z",
          source: "cf-api",
          created_at: STAMP,
        },
        {
          contest_id: "cf:3010",
          mode: "virtual",
          started_at: "2026-10-01T00:00:00.000Z",
          source: "cf-api",
          created_at: STAMP,
        },
        {
          contest_id: "cf:3007",
          mode: "virtual",
          started_at: "2026-11-01T00:00:00.000Z",
          source: "cf-api",
          created_at: STAMP,
        },
      ])
      .execute();

    // Act
    const after = await compute(db, true);

    // Assert
    expect(after.missed).toBe(2);
    expect(after.global.evidence).toBe(before.global.evidence + 2);
    expect(after.global.value).toBeLessThan(before.global.value);
    expect(node(after, "implementation")?.evidence).toBe(4);
    expect(node(after, "implementation")?.value).toBeLessThan(
      node(before, "implementation")?.value ?? -Infinity,
    );
    expect(node(after, "shortest-paths")?.evidence).toBe(3);
    expect(node(after, "shortest-paths")?.lastEvidenceAt).toBe("2026-11-01T00:00:00.000Z");
    expect(node(after, "dijkstra")?.evidence).toBe(2);
    expect(node(after, "dp")?.evidence).toBe(1);
  });

  it("skill model never suggests one problem twice and lets deeper nodes pick first", async () => {
    // Arrange
    const db = await seed();

    // Act
    const report = await compute(db, true);

    // Assert
    const ids = report.nodes.flatMap((n) =>
      n.suggestions.flatMap((s) => (s.problem === null ? [] : [s.problem.id])),
    );
    expect(new Set(ids).size).toBe(ids.length);
    const paths = node(report, "shortest-paths")?.suggestions ?? [];
    // The seed has one "shortest paths" problem per rating and I tried the
    // ones at 1800 and 2000, so only those targets may stay empty.
    expect(paths).toHaveLength(3);
    for (const s of paths) expect(s.problem === null).toBe(s.target === 1800 || s.target === 2000);
  });

  it("skill model suggests unattempted catalog problems of the node", async () => {
    // Arrange
    const db = await seed();

    // Act
    const report = await compute(db, true);

    // Assert
    const picks = node(report, "shortest-paths")?.suggestions ?? [];
    expect(picks).toHaveLength(3);
    const ids = picks.flatMap((p) => (p.problem === null ? [] : [p.problem.id]));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain("cf:3010A");
    expect(ids).not.toContain("cf:3012A");
    expect(ids.every((id) => id.endsWith("A"))).toBe(true);
  });

  it("skill model saves one snapshot row per node with evidence", async () => {
    // Arrange
    const db = await seed();

    // Act
    const report = await compute(db);
    const rows = await db.selectFrom("skill_estimate").selectAll().orderBy("node_id").execute();

    // Assert
    expect(report.saved).toBe(report.nodes.length);
    expect(rows).toHaveLength(report.nodes.length);
    const dijkstra = rows.find((r) => r.node_id === "dijkstra");
    expect(dijkstra).toMatchObject({
      model_version: MODEL_VERSION,
      computed_at: STAMP,
      evidence_count: 2,
      last_evidence_at: "2026-11-01T00:00:00.000Z",
      taxonomy_version: TAXONOMY.version,
    });
    expect(dijkstra?.value).toBeCloseTo(node(report, "dijkstra")?.value ?? 0, 6);
  });

  it("skill model dry run writes nothing and gives the same result twice", async () => {
    // Arrange
    const db = await seed();

    // Act
    const first = await compute(db, true);
    const second = await compute(db, true);
    const rows = await db.selectFrom("skill_estimate").selectAll().execute();

    // Assert
    expect(first.saved).toBe(0);
    expect(rows).toEqual([]);
    expect(second).toEqual(first);
  });

  it("skill model on an empty database has no nodes and the global prior", async () => {
    // Arrange
    const db = openDatabase(":memory:");
    dbs.push(db);
    await migrateToLatest(db);

    // Act
    const report = await compute(db);

    // Assert
    expect(report.nodes).toEqual([]);
    expect(report.global).toEqual({ value: 1500, uncertainty: 500, evidence: 0 });
    expect(report.csesFit).toBeNull();
    expect(report.missed).toBe(0);
    expect(report.saved).toBe(0);
  });

  it("skill model uses latest agent difficulty estimate only when judge rating is missing", async () => {
    // Arrange
    const db = await seed();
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
        started_at: STAMP,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("difficulty_estimate")
      .values([
        {
          problem_id: "gempro:x",
          rating: 1200,
          confidence: 0.6,
          agent_run_id: run.id,
          created_at: "2026-11-25T00:00:00.000Z",
        },
        {
          problem_id: "gempro:x",
          rating: 2100,
          confidence: 0.9,
          agent_run_id: run.id,
          created_at: "2026-11-26T00:00:00.000Z",
        },
        // Must be ignored because cf:3010A already has a CF judge rating.
        {
          problem_id: "cf:3010A",
          rating: 3500,
          confidence: 0.9,
          agent_run_id: run.id,
          created_at: "2026-11-26T00:00:00.000Z",
        },
      ])
      .execute();
    const before = await compute(
      await (async () => {
        const baseline = await seed();
        dbs.push(baseline);
        return baseline;
      })(),
      true,
    );

    // Act
    const report = await compute(db, true);

    // Assert
    expect(report.sites.find((s) => s.site === "gempro")).toEqual({
      site: "gempro",
      rated: 1,
      unrated: 0,
    });
    expect(report.global.evidence).toBe(before.global.evidence + 1);
    expect(node(report, "implementation")?.evidence).toBe(4);
    expect(node(report, "implementation")?.value).toBeGreaterThan(
      node(before, "implementation")?.value ?? Infinity,
    );
  });
});
