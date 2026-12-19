import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import { fixedClock } from "../core/clock.ts";
import { recordCause } from "../review/causes.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import type { CauseRole, Database } from "../store/schema.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import {
  applyCauses,
  computePitfalls,
  parsePitfallNodes,
  recurringPitfalls,
  renderPitfalls,
  scorePitfalls,
  type PitfallReport,
  type PitfallStat,
} from "./pitfalls.ts";

const NOW = Date.UTC(2026, 11, 15, 12);
const STAMP = new Date(NOW).toISOString();
const TAXONOMY = loadTaxonomy();
const SHA = "a".repeat(64);
const DAY_MS = 86_400_000;
const ago = (days: number) => new Date(NOW - days * DAY_MS).toISOString();

const dbs: Kysely<Database>[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.destroy();
});

const result = (...nodes: string[]) =>
  JSON.stringify({
    summary: "s",
    pitfalls: nodes.map((node_id) => ({ node_id, evidence: "e" })),
  });

async function emptyDb(): Promise<Kysely<Database>> {
  const db = openDatabase(":memory:");
  dbs.push(db);
  await migrateToLatest(db);
  await db
    .insertInto("problem")
    .values({
      id: "cf:1A",
      site: "cf",
      code: "1A",
      created_at: STAMP,
      updated_at: STAMP,
    })
    .execute();
  return db;
}

async function addAttempt(
  db: Kysely<Database>,
  submittedAt: string | null,
  verdict = "AC",
): Promise<number> {
  const row = await db
    .insertInto("attempt")
    .values({
      problem_id: "cf:1A",
      origin: "cf-api",
      verdict,
      submitted_at: submittedAt,
      submitted_at_precision: submittedAt === null ? null : "exact",
      created_at: STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}

async function addEvaluation(
  db: Kysely<Database>,
  attemptId: number,
  resultJson: string,
  options: { createdAt?: string; schemaId?: string; schemaVersion?: number } = {},
): Promise<void> {
  const run = await db
    .insertInto("agent_run")
    .values({
      agent: "agy",
      model: "m",
      prompt_id: options.schemaId ?? "attempt-eval",
      prompt_version: 1,
      input_sha256: SHA,
      status: "ok",
      output_json: "{}",
      started_at: STAMP,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("evaluation")
    .values({
      attempt_id: attemptId,
      agent_run_id: run.id,
      schema_id: options.schemaId ?? "attempt-eval",
      schema_version: options.schemaVersion ?? 1,
      result_json: resultJson,
      created_at: options.createdAt ?? STAMP,
    })
    .execute();
}

const obs = (attemptId: number, nodeIds: string[], date: string | null) => ({
  attemptId,
  nodeIds,
  date,
});

const addCause = (
  db: Kysely<Database>,
  attemptId: number,
  cause: string,
  options: { role?: CauseRole; daysAgo?: number } = {},
) =>
  recordCause(
    { db, taxonomy: TAXONOMY, clock: fixedClock(NOW - (options.daysAgo ?? 0) * DAY_MS) },
    { attemptId, role: options.role ?? "failure", cause, note: null },
  );

const compute = (db: Kysely<Database>) =>
  computePitfalls({ db, taxonomy: TAXONOMY, clock: fixedClock(NOW) });

describe("applyCauses", () => {
  const evaluated = [obs(1, ["pit-overflow", "pit-precision"], ago(1))];

  it("applyCauses given a pitfall cause replaces the evaluation pitfalls", () => {
    // Act
    const observations = applyCauses(evaluated, [
      { attemptId: 1, cause: { nodeId: "pit-fast-io", code: null }, date: ago(1) },
    ]);

    // Assert
    expect(observations).toEqual([{ ...obs(1, ["pit-fast-io"], ago(1)), manual: true }]);
  });

  it.each(["misread", "wrong-idea", "implementation"] as const)(
    "applyCauses given a not-a-pitfall code drops the attempt (%s)",
    (code) => {
      // Act
      const observations = applyCauses(evaluated, [
        { attemptId: 1, cause: { nodeId: null, code }, date: ago(1) },
      ]);

      // Assert
      expect(observations).toEqual([]);
    },
  );

  it("applyCauses given an unknown cause keeps the evaluation", () => {
    // Act: the second attempt has no evaluation to fall back on
    const observations = applyCauses(evaluated, [
      { attemptId: 1, cause: { nodeId: null, code: "unknown" }, date: ago(1) },
      { attemptId: 2, cause: { nodeId: null, code: "unknown" }, date: ago(1) },
    ]);

    // Assert
    expect(observations).toEqual(evaluated);
  });
});

describe("computePitfalls with manual causes", () => {
  it("computePitfalls lets the newest failure cause replace the evaluation", async () => {
    // Arrange: the first attempt was corrected twice, the second ended in "unknown"
    const db = await emptyDb();
    const first = await addAttempt(db, ago(2), "WA");
    const second = await addAttempt(db, ago(2), "WA");
    await addEvaluation(db, first, result("pit-overflow"));
    await addEvaluation(db, second, result("pit-edge-cases"));
    await addCause(db, first, "pit-precision", { daysAgo: 1 });
    await addCause(db, first, "pit-fast-io");
    await addCause(db, second, "pit-off-by-one", { daysAgo: 1 });
    await addCause(db, second, "unknown");

    // Act
    const report = await compute(db);

    // Assert
    expect(report.evaluated).toBe(2);
    expect(report.stats.map((s) => [s.nodeId, s.count, s.manual])).toEqual([
      ["pit-edge-cases", 1, undefined],
      ["pit-fast-io", 1, 1],
    ]);
  });

  it("computePitfalls counts a cause on an attempt without evaluation at the attempt date", async () => {
    // Arrange: recorded today, about an attempt one half-life old
    const db = await emptyDb();
    const attempt = await addAttempt(db, ago(182.5), "WA");
    await addCause(db, attempt, "pit-overflow");

    // Act
    const report = await compute(db);

    // Assert
    expect(report.evaluated).toBe(0);
    expect(report.stats).toHaveLength(1);
    expect(report.stats[0]).toMatchObject({ nodeId: "pit-overflow", count: 1, manual: 1 });
    expect(report.stats[0]?.score).toBeCloseTo(0.5, 9);
    expect(report.stats[0]?.lastAt).toBe(ago(182.5));
  });

  it("computePitfalls halves a cause on an undated attempt", async () => {
    // Arrange
    const db = await emptyDb();
    const attempt = await addAttempt(db, null, "WA");
    await addCause(db, attempt, "pit-overflow");

    // Act
    const report = await compute(db);

    // Assert
    expect(report.stats).toEqual([
      { nodeId: "pit-overflow", count: 1, manual: 1, score: 0.5, lastAt: null },
    ]);
  });

  it("computePitfalls ignores fix causes", async () => {
    // Arrange
    const db = await emptyDb();
    const first = await addAttempt(db, ago(2), "WA");
    const second = await addAttempt(db, ago(2), "WA");
    await addEvaluation(db, first, result("pit-overflow"));
    await addCause(db, first, "misread", { role: "fix" });
    await addCause(db, second, "pit-precision", { role: "fix" });

    // Act
    const report = await compute(db);

    // Assert
    expect(report.stats).toEqual([
      { nodeId: "pit-overflow", count: 1, score: expect.any(Number) as number, lastAt: ago(2) },
    ]);
  });

  it("computePitfalls ignores a cause node that left the taxonomy", async () => {
    // Arrange: written past `parseCause`, which refuses such a node
    const db = await emptyDb();
    const attempt = await addAttempt(db, ago(2), "WA");
    await addEvaluation(db, attempt, result("pit-overflow"));
    await db
      .insertInto("attempt_cause")
      .values({
        attempt_id: attempt,
        role: "failure",
        node_id: "pit-gone",
        code: null,
        note: null,
        created_at: STAMP,
      })
      .execute();

    // Act
    const report = await compute(db);

    // Assert: the manual answer still replaces the evaluation
    expect(report.stats).toEqual([]);
  });
});

describe("parsePitfallNodes", () => {
  it("parsePitfallNodes given an evaluation result extracts unique node ids", () => {
    // Arrange
    const json = result("pit-overflow", "pit-precision", "pit-overflow");

    // Act
    const nodes = parsePitfallNodes(json);

    // Assert
    expect(nodes).toEqual(["pit-overflow", "pit-precision"]);
  });

  it("parsePitfallNodes given an evaluation without pitfalls returns an empty list", () => {
    expect(parsePitfallNodes(result())).toEqual([]);
  });

  it("parsePitfallNodes given malformed or foreign json returns null", () => {
    expect(parsePitfallNodes("{not json")).toBeNull();
    expect(parsePitfallNodes("[]")).toBeNull();
    expect(parsePitfallNodes('{"summary":"s"}')).toBeNull();
    expect(parsePitfallNodes('{"pitfalls":"pit-overflow"}')).toBeNull();
    expect(parsePitfallNodes('{"pitfalls":[{"evidence":"e"}]}')).toBeNull();
  });
});

describe("scorePitfalls", () => {
  it("scorePitfalls weights each attempt by recency and counts it once per pitfall", () => {
    // Arrange: one attempt a half-life old, another today that repeats the node
    const observations = [
      obs(1, ["pit-overflow", "pit-overflow"], ago(182.5)),
      obs(2, ["pit-overflow", "pit-precision"], ago(0)),
    ];

    // Act
    const stats = scorePitfalls(observations, TAXONOMY, NOW);

    // Assert
    expect(stats).toHaveLength(2);
    expect(stats[0]?.nodeId).toBe("pit-overflow");
    expect(stats[0]?.count).toBe(2);
    expect(stats[0]?.score).toBeCloseTo(1.5, 9);
    expect(stats[0]?.lastAt).toBe(ago(0));
    expect(stats[1]).toEqual({ nodeId: "pit-precision", count: 1, score: 1, lastAt: ago(0) });
  });

  it("scorePitfalls ignores nodes outside the taxonomy or the pitfall dimension", () => {
    // Arrange
    const observations = [obs(1, ["pit-nope", "dp", "pit-fast-io"], ago(1))];

    // Act
    const stats = scorePitfalls(observations, TAXONOMY, NOW);

    // Assert
    expect(stats.map((s) => s.nodeId)).toEqual(["pit-fast-io"]);
  });

  it("scorePitfalls halves an undated attempt and orders by score then id", () => {
    // Arrange: both have one count; the undated one weighs 0.5
    const observations = [
      obs(1, ["pit-precision", "pit-off-by-one"], null),
      obs(2, ["pit-off-by-one", "pit-edge-cases"], ago(0)),
      obs(3, ["pit-edge-cases"], ago(0)),
    ];

    // Act
    const stats = scorePitfalls(observations, TAXONOMY, NOW);

    // Assert
    expect(stats.map((s) => [s.nodeId, s.count, s.score, s.lastAt])).toEqual([
      ["pit-edge-cases", 2, 2, ago(0)],
      ["pit-off-by-one", 2, 1.5, ago(0)],
      ["pit-precision", 1, 0.5, null],
    ]);
  });

  it("scorePitfalls counts the attempts that came from a manual cause", () => {
    // Arrange
    const observations = [
      { ...obs(1, ["pit-overflow"], ago(0)), manual: true },
      obs(2, ["pit-overflow"], ago(0)),
      { ...obs(3, ["pit-overflow"], ago(0)), manual: true },
      obs(4, ["pit-precision"], ago(0)),
    ];

    // Act
    const stats = scorePitfalls(observations, TAXONOMY, NOW);

    // Assert: without a manual attempt the stat carries no manual count
    expect(stats.map((s) => [s.nodeId, s.count, s.manual])).toEqual([
      ["pit-overflow", 3, 2],
      ["pit-precision", 1, undefined],
    ]);
    expect(Object.keys(stats[1] as PitfallStat)).not.toContain("manual");
  });
});

describe("recurringPitfalls", () => {
  it("recurringPitfalls keeps at most three pitfalls with at least two occurrences", () => {
    // Arrange
    const stat = (nodeId: string, count: number, score: number): PitfallStat => ({
      nodeId,
      count,
      score,
      lastAt: null,
    });
    const stats = [
      stat("pit-a", 5, 5),
      stat("pit-b", 1, 4.5),
      stat("pit-c", 4, 4),
      stat("pit-d", 3, 3),
      stat("pit-e", 2, 2),
    ];

    // Act
    const recurring = recurringPitfalls(stats);

    // Assert
    expect(recurring.map((s) => s.nodeId)).toEqual(["pit-a", "pit-c", "pit-d"]);
  });
});

describe("computePitfalls", () => {
  it("computePitfalls on an empty database returns no pitfalls", async () => {
    // Arrange
    const db = await emptyDb();

    // Act
    const report = await computePitfalls({ db, taxonomy: TAXONOMY, clock: fixedClock(NOW) });

    // Assert
    expect(report).toEqual({ computedAt: STAMP, evaluated: 0, skipped: 0, stats: [] });
  });

  it("computePitfalls uses only the newest evaluation of each attempt", async () => {
    // Arrange: a forced re-run replaced overflow by precision
    const db = await emptyDb();
    const attempt = await addAttempt(db, ago(10));
    await addEvaluation(db, attempt, result("pit-overflow"), { createdAt: ago(5) });
    await addEvaluation(db, attempt, result("pit-precision"), { createdAt: ago(1) });
    await addEvaluation(db, attempt, result("pit-fast-io"), { createdAt: ago(1) });

    // Act
    const report = await computePitfalls({ db, taxonomy: TAXONOMY, clock: fixedClock(NOW) });

    // Assert: same created_at, so the highest id wins
    expect(report.evaluated).toBe(1);
    expect(report.stats.map((s) => s.nodeId)).toEqual(["pit-fast-io"]);
  });

  it("computePitfalls dates by the attempt, not by the evaluation", async () => {
    // Arrange
    const db = await emptyDb();
    const attempt = await addAttempt(db, ago(182.5));
    await addEvaluation(db, attempt, result("pit-overflow"), { createdAt: ago(0) });

    // Act
    const report = await computePitfalls({ db, taxonomy: TAXONOMY, clock: fixedClock(NOW) });

    // Assert
    expect(report.stats).toHaveLength(1);
    expect(report.stats[0]?.score).toBeCloseTo(0.5, 9);
    expect(report.stats[0]?.lastAt).toBe(ago(182.5));
  });

  it("computePitfalls skips and counts rows that do not parse", async () => {
    // Arrange: the newest row of the second attempt is unreadable
    const db = await emptyDb();
    const first = await addAttempt(db, ago(2));
    const second = await addAttempt(db, ago(3));
    await addEvaluation(db, first, result("pit-overflow"));
    await addEvaluation(db, second, result("pit-precision"), { createdAt: ago(4) });
    await addEvaluation(db, second, '{"summary":"no pitfalls field"}', { createdAt: ago(1) });

    // Act
    const report = await computePitfalls({ db, taxonomy: TAXONOMY, clock: fixedClock(NOW) });

    // Assert
    expect(report.skipped).toBe(1);
    expect(report.evaluated).toBe(1);
    expect(report.stats.map((s) => s.nodeId)).toEqual(["pit-overflow"]);
  });

  it("computePitfalls reads evaluations of any schema version and ignores other schemas", async () => {
    // Arrange
    const db = await emptyDb();
    const old = await addAttempt(db, ago(2), "WA");
    const other = await addAttempt(db, ago(2), "WA");
    await addEvaluation(db, old, result("pit-overflow"), { schemaVersion: 7 });
    await addEvaluation(db, other, result("pit-precision"), { schemaId: "attempt-hint" });

    // Act
    const report = await computePitfalls({ db, taxonomy: TAXONOMY, clock: fixedClock(NOW) });

    // Assert
    expect(report.evaluated).toBe(1);
    expect(report.stats.map((s) => s.nodeId)).toEqual(["pit-overflow"]);
  });
});

describe("renderPitfalls", () => {
  const stats: PitfallStat[] = [
    { nodeId: "pit-overflow", count: 3, score: 2.345, lastAt: "2026-11-02T10:00:00.000Z" },
    { nodeId: "pit-precision", count: 1, score: 0.5, lastAt: null },
  ];
  const report: PitfallReport = { computedAt: STAMP, evaluated: 4, skipped: 0, stats };

  it("renderPitfalls lists count, score and last date", () => {
    // Act
    const out = renderPitfalls(report, { minEvidence: 1 });

    // Assert
    expect(out).toBe(
      [
        "pitfalls · 2026-12-15 · 4 evaluated attempts",
        "pit-overflow  2.35  (3 attempts, last 2026-11-02)",
        "pit-precision  0.50  (1 attempt)",
        "",
      ].join("\n"),
    );
  });

  it("renderPitfalls filters by minimum evidence", () => {
    // Act
    const out = renderPitfalls(report, { minEvidence: 2 });

    // Assert
    expect(out).toContain("pit-overflow");
    expect(out).not.toContain("pit-precision");
  });

  it("renderPitfalls on no data says to run lubu eval", () => {
    // Act
    const empty = renderPitfalls({ ...report, evaluated: 0, stats: [] }, { minEvidence: 1 });
    const filtered = renderPitfalls(report, { minEvidence: 9 });

    // Assert
    expect(empty).toContain("no pitfalls yet: run lubu eval on some attempts first");
    expect(filtered).toContain("no pitfalls yet: run lubu eval on some attempts first");
  });

  it("renderPitfalls on no data also points to lubu review", () => {
    // Act
    const out = renderPitfalls({ ...report, evaluated: 0, stats: [] }, { minEvidence: 1 });

    // Assert
    expect(out).toContain("lubu review");
  });

  it("renderPitfalls splits manual and eval attempts when any line has a manual cause", () => {
    // Arrange
    const [overflow, precision] = stats as [PitfallStat, PitfallStat];

    // Act
    const out = renderPitfalls(
      { ...report, stats: [{ ...overflow, manual: 1 }, precision] },
      { minEvidence: 1 },
    );

    // Assert
    expect(out).toBe(
      [
        "pitfalls · 2026-12-15 · 4 evaluated attempts",
        "pit-overflow  2.35  (3 attempts: 1 manual, 2 eval, last 2026-11-02)",
        "pit-precision  0.50  (1 attempt: 0 manual, 1 eval)",
        "",
      ].join("\n"),
    );
  });

  it("renderPitfalls mentions skipped evaluations", () => {
    // Act
    const out = renderPitfalls({ ...report, skipped: 2 }, { minEvidence: 1 });

    // Assert
    expect(out).toContain("2 evaluations skipped: result did not parse");
    expect(renderPitfalls({ ...report, skipped: 1 }, { minEvidence: 1 })).toContain(
      "1 evaluation skipped: result did not parse",
    );
  });
});
