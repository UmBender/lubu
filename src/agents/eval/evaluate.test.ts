import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { seedAttempt } from "../../../tests/fixtures/capture.ts";
import { fixedClock } from "../../core/clock.ts";
import { storeCode } from "../../store/code-store.ts";
import { migrateToLatest, openDatabase } from "../../store/db.ts";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import type { AgentCall, AgentRunner } from "../runner.ts";
import { evaluateAttempt } from "./evaluate.ts";
import type { Sample } from "./samples.ts";
import type { EvalAnswer } from "./schema.ts";
import type { LocalVerifier, VerifyRequest } from "./verify.ts";

const TAXONOMY = loadTaxonomy();
const CLOCK = fixedClock(Date.UTC(2026, 11, 14, 22));
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setup() {
  const dataDir = mkdtempSync(join(tmpdir(), "lubu-eval-"));
  dirs.push(dataDir);
  const db = openDatabase(":memory:");
  await migrateToLatest(db);
  const stored = storeCode(
    dataDir,
    Buffer.from("#include <iostream>\nint main(){int s=0;}\n"),
    "cpp",
  );
  const attemptId = await seedAttempt(db, {
    problem: "cf:2293B",
    origin: "submit",
    verdict: "WA",
    sha: stored.sha256,
    sourceRef: "contest/cf/2293/b.cpp",
  });
  return { db, dataDir, attemptId };
}

function fakeRunner(answer: EvalAnswer, seenPrompts: string[]): AgentRunner {
  return {
    agent: "claude",
    run<T>(call: AgentCall<T>) {
      seenPrompts.push(call.prompt);
      const parsed = call.schema.parse(answer);
      return Promise.resolve({
        status: "ok",
        output: parsed,
        raw: JSON.stringify(parsed),
        usage: { inputTokens: 200, outputTokens: 80 },
      });
    },
  };
}

const SAMPLE_ANSWER: EvalAnswer = {
  summary: "WA likely caused by 32-bit integer overflow in accumulator.",
  time_complexity: "O(N)",
  space_complexity: "O(1)",
  bottlenecks: [],
  pitfalls: [{ node_id: "pit-overflow", evidence: "int s accumulates up to 1e14" }],
  writeup_review: null,
  socratic_questions: ["What is the largest value s can reach under the problem constraints?"],
};

describe("evaluateAttempt", () => {
  it("evaluate records evaluation in sqlite and reuses cache on second run", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const prompts: string[] = [];
    const runner = fakeRunner(SAMPLE_ANSWER, prompts);

    // Act
    const first = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: null,
    });
    const second = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: null,
    });

    // Assert
    expect(first.status).toBe("evaluated");
    expect(second.status).toBe("cached");
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatch(/socratic|never.*fixed code|do not.*corrected code/i);
    const evalRows = await db.selectFrom("evaluation").selectAll().execute();
    expect(evalRows).toHaveLength(1);
    expect(evalRows[0]?.attempt_id).toBe(attemptId);
    const runRows = await db.selectFrom("agent_run").selectAll().execute();
    expect(runRows).toHaveLength(1);
    expect(runRows[0]?.agent).toBe("claude");
    expect(runRows[0]?.model).toBe("opus");
    await db.destroy();
  });

  it("evaluate includes writeup review and respects dry-run and force", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const prompts: string[] = [];
    const withWriteup: EvalAnswer = {
      ...SAMPLE_ANSWER,
      writeup_review: {
        logical_gaps: ["Claims greedy choice is optimal without an exchange argument."],
        unclear_points: ["Loop invariant is not stated."],
      },
    };
    const runner = fakeRunner(withWriteup, prompts);

    // Act
    const dry = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: "# Writeup\nGreedy works because it is obvious.\n",
      dryRun: true,
    });
    const first = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: "# Writeup\nGreedy works because it is obvious.\n",
    });
    const forced = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner,
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: "# Writeup\nGreedy works because it is obvious.\n",
      force: true,
    });

    // Assert
    expect(dry.status).toBe("dry-run");
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain("Greedy works because it is obvious.");
    expect(first.status).toBe("evaluated");
    expect(forced.status).toBe("evaluated");
    if (first.status === "evaluated") {
      expect(first.result.writeup_review?.logical_gaps).toHaveLength(1);
    }
    const evalRows = await db.selectFrom("evaluation").selectAll().execute();
    expect(evalRows).toHaveLength(2);
    await db.destroy();
  });
});

/** A verifier that never runs anything; every report has another time. */
function fakeVerifier(compiler = "g++ 1") {
  const seen = { probes: 0, verified: [] as VerifyRequest[] };
  const verifier: LocalVerifier = {
    probe() {
      seen.probes += 1;
      return Promise.resolve({ ok: true, compiler });
    },
    verify(request) {
      seen.verified.push(request);
      return Promise.resolve({
        status: "ran",
        compiler: request.compiler,
        warnings: "main.cpp:3: warning: comparison of integers",
        samples: [
          { name: "1", status: "PASS", timeMs: seen.verified.length, input: "1", detail: null },
          {
            name: "2",
            status: "WA",
            timeMs: 40 + seen.verified.length,
            input: "2 2",
            detail: 'line 1: expected "4", got "5"',
          },
        ],
      });
    },
  };
  return { verifier, seen };
}

const SAMPLES: Sample[] = [
  { name: "1", input: "1", expected: "1" },
  { name: "2", input: "2 2", expected: "4" },
];

describe("evaluateAttempt with local verification", () => {
  it("evaluate puts the local report and its caveats in the prompt", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const prompts: string[] = [];
    const { verifier, seen } = fakeVerifier("g++ 9.9");

    // Act
    const outcome = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: null,
      verifier,
      samples: SAMPLES,
    });

    // Assert
    expect(seen.verified).toEqual([
      {
        code: "#include <iostream>\nint main(){int s=0;}\n",
        samples: SAMPLES,
        compiler: "g++ 9.9",
      },
    ]);
    expect(outcome.status).toBe("evaluated");
    expect(outcome.verification).toMatchObject({ status: "ran", compiler: "g++ 9.9" });
    const prompt = prompts[0] ?? "";
    expect(prompt).toContain("g++ 9.9");
    expect(prompt).toContain("main.cpp:3: warning: comparison of integers");
    expect(prompt).toContain("sample 1: PASS");
    expect(prompt).toContain("sample 2: WA");
    expect(prompt).toContain('line 1: expected "4", got "5"');
    expect(prompt).toContain("2 2");
    expect(prompt).toMatch(/several (?:valid|correct) answers/i);
    expect(prompt).toMatch(/times and TLE are indicative/i);
    const run = await db.selectFrom("agent_run").selectAll().executeTakeFirstOrThrow();
    expect(run).toMatchObject({ prompt_id: "attempt-eval", prompt_version: 2 });
    const row = await db.selectFrom("evaluation").selectAll().executeTakeFirstOrThrow();
    expect(row).toMatchObject({ schema_id: "attempt-eval", schema_version: 1 });
    await db.destroy();
  });

  it("evaluate reuses the cache without compiling even when times would differ", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const prompts: string[] = [];
    const { verifier, seen } = fakeVerifier();
    const options = {
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high" as const,
      writeup: null,
      verifier,
      samples: SAMPLES,
    };

    // Act
    const first = await evaluateAttempt(options);
    const second = await evaluateAttempt(options);
    const forced = await evaluateAttempt({ ...options, force: true });

    // Assert
    expect([first.status, second.status, forced.status]).toEqual([
      "evaluated",
      "cached",
      "evaluated",
    ]);
    expect(second.verification).toBeNull();
    expect(seen.verified).toHaveLength(2);
    expect(prompts).toHaveLength(2);
    await db.destroy();
  });

  it("evaluate given new samples or another compiler misses the cache", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const prompts: string[] = [];
    const options = {
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high" as const,
      writeup: null,
      verifier: fakeVerifier("g++ 1").verifier,
      samples: SAMPLES,
    };

    // Act
    await evaluateAttempt(options);
    const newSample = await evaluateAttempt({
      ...options,
      samples: [...SAMPLES, { name: "3", input: "3", expected: "3" }],
    });
    const newCompiler = await evaluateAttempt({
      ...options,
      verifier: fakeVerifier("g++ 2").verifier,
    });
    const unverified = await evaluateAttempt({ ...options, verifier: null });

    // Assert
    expect([newSample.status, newCompiler.status, unverified.status]).toEqual([
      "evaluated",
      "evaluated",
      "evaluated",
    ]);
    expect(prompts).toHaveLength(4);
    await db.destroy();
  });

  it("evaluate without a verifier, on a dry run or for another language does not compile", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const python = storeCode(dataDir, Buffer.from("print(1)\n"), "py");
    await db
      .updateTable("attempt")
      .set({ code_sha256: python.sha256, code_path: python.path })
      .where("id", "=", attemptId)
      .execute();
    const prompts: string[] = [];
    const { verifier, seen } = fakeVerifier();
    const options = {
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high" as const,
      writeup: null,
      samples: SAMPLES,
    };

    // Act
    const disabled = await evaluateAttempt({ ...options, verifier: null });
    const dry = await evaluateAttempt({ ...options, verifier, dryRun: true });
    const otherLanguage = await evaluateAttempt({ ...options, verifier });
    const again = await evaluateAttempt({ ...options, verifier });

    // Assert
    expect(disabled.verification).toMatchObject({ status: "skipped", reason: "disabled" });
    expect(dry.verification).toMatchObject({ status: "skipped", reason: "dry-run" });
    expect(otherLanguage.verification).toMatchObject({ status: "skipped", reason: "not-cpp" });
    expect(again).toMatchObject({ status: "cached", verification: { reason: "not-cpp" } });
    expect(prompts[1]).toMatch(/local verification: not run/i);
    expect(seen).toEqual({ probes: 0, verified: [] });
    await db.destroy();
  });
});

describe("evaluateAttempt with contest timing", () => {
  const START = Date.parse("2026-10-01T12:00:00.000Z");
  const MINUTE = 60_000;

  async function seedContestParticipation(
    db: Awaited<ReturnType<typeof setup>>["db"],
    contestId: string,
    mode: "live" | "virtual" | "practice",
  ): Promise<number> {
    await db
      .insertInto("contest")
      .values({
        id: contestId,
        site: contestId.slice(0, contestId.indexOf(":")),
        name: contestId,
        created_at: new Date(START).toISOString(),
        updated_at: new Date(START).toISOString(),
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    const row = await db
      .insertInto("participation")
      .values({
        contest_id: contestId,
        mode,
        started_at: new Date(START).toISOString(),
        source: "test",
        created_at: new Date(START).toISOString(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  }

  it("evaluate prints contest timing context when present", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const pId = await seedContestParticipation(db, "cf:2293", "live");
    await db
      .updateTable("attempt")
      .set({
        participation_id: pId,
        submitted_at: new Date(START + 48 * MINUTE).toISOString(),
        submitted_at_precision: "exact",
      })
      .where("id", "=", attemptId)
      .execute();
    const prompts: string[] = [];

    // Act
    const dry = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: null,
      dryRun: true,
    });
    const evaluated = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: null,
    });

    // Assert
    expect(dry.contestTiming).toEqual({
      minutes: 48,
      from: "start",
      thresholdMinutes: null,
      slow: null,
    });
    expect(evaluated.contestTiming).toEqual({
      minutes: 48,
      from: "start",
      thresholdMinutes: null,
      slow: null,
    });
    expect(prompts[0]).toContain("Contest timing: 48 min (from start)");
    await db.destroy();
  });

  it("evaluate omits contest timing from prompt when absent", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const prompts: string[] = [];

    // Act
    const outcome = await evaluateAttempt({
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high",
      writeup: null,
    });

    // Assert
    expect(outcome.contestTiming).toBeNull();
    expect(prompts[0]).not.toContain("Contest timing:");
    await db.destroy();
  });

  it("evaluate cache key includes contest timing context", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const pId = await seedContestParticipation(db, "cf:2293", "live");
    await db
      .updateTable("attempt")
      .set({
        participation_id: pId,
        submitted_at: new Date(START + 20 * MINUTE).toISOString(),
        submitted_at_precision: "exact",
      })
      .where("id", "=", attemptId)
      .execute();
    const prompts: string[] = [];
    const options = {
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high" as const,
      writeup: null,
    };

    // Act: first run evaluated, identical run cached, changed timing invalidates cache
    const first = await evaluateAttempt(options);
    const second = await evaluateAttempt(options);
    await db
      .updateTable("attempt")
      .set({ submitted_at: new Date(START + 48 * MINUTE).toISOString() })
      .where("id", "=", attemptId)
      .execute();
    const third = await evaluateAttempt(options);

    // Assert
    expect([first.status, second.status, third.status]).toEqual([
      "evaluated",
      "cached",
      "evaluated",
    ]);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain("Contest timing: 20 min (from start)");
    expect(prompts[1]).toContain("Contest timing: 48 min (from start)");
    await db.destroy();
  });

  it("evaluate includes peer and higher rating benchmarks in prompt output and cache key", async () => {
    // Arrange
    const { db, dataDir, attemptId } = await setup();
    const pId = await seedContestParticipation(db, "cf:2293", "live");
    await db
      .updateTable("attempt")
      .set({
        participation_id: pId,
        submitted_at: new Date(START + 35 * MINUTE).toISOString(),
        submitted_at_precision: "exact",
      })
      .where("id", "=", attemptId)
      .execute();
    const prompts: string[] = [];
    const options = {
      db,
      dataDir,
      taxonomy: TAXONOMY,
      runner: fakeRunner(SAMPLE_ANSWER, prompts),
      clock: CLOCK,
      attemptId,
      model: "opus",
      effort: "high" as const,
      writeup: null,
    };

    // Act 1: evaluate without benchmarks (T29 fallback)
    const before = await evaluateAttempt(options);

    // Insert peer and higher benchmarks for (cf:2293B, cf:2293)
    await db
      .insertInto("contest_peer_benchmark")
      .values([
        {
          problem_id: "cf:2293B",
          contest_id: "cf:2293",
          band: "peer",
          p25_minutes: 12,
          median_minutes: 18,
          p75_minutes: 27,
          sample_size: 140,
          rating_low: 1800,
          rating_high: 2000,
          source: "cf-api",
          fetched_at: new Date(START).toISOString(),
        },
        {
          problem_id: "cf:2293B",
          contest_id: "cf:2293",
          band: "higher",
          p25_minutes: 8,
          median_minutes: 11,
          p75_minutes: 16,
          sample_size: 65,
          rating_low: 2100,
          rating_high: 2300,
          source: "cf-api",
          fetched_at: new Date(START).toISOString(),
        },
      ])
      .execute();

    // Act 2: adding benchmarks invalidates cache; repeating hits cache; updating invalidates cache
    const withBench = await evaluateAttempt(options);
    const cached = await evaluateAttempt(options);
    await db
      .updateTable("contest_peer_benchmark")
      .set({ median_minutes: 20 })
      .where("problem_id", "=", "cf:2293B")
      .where("band", "=", "peer")
      .execute();
    const updated = await evaluateAttempt(options);

    // Assert
    expect([before.status, withBench.status, cached.status, updated.status]).toEqual([
      "evaluated",
      "evaluated",
      "cached",
      "evaluated",
    ]);
    expect(prompts).toHaveLength(3);
    expect(prompts[0]).not.toContain("Contest peer benchmarks:");
    expect(prompts[1]).toContain(
      "Contest peer benchmarks: peers (1900±100): med 18m / p75 27m (n=140); higher (2100–2300): med 11m / p75 16m (n=65)",
    );
    expect(prompts[2]).toContain(
      "Contest peer benchmarks: peers (1900±100): med 20m / p75 27m (n=140); higher (2100–2300): med 11m / p75 16m (n=65)",
    );
    expect(withBench.contestTiming?.peerBenchmarks).toHaveLength(2);
    await db.destroy();
  });
});
