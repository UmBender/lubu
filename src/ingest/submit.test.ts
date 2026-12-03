import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  attemptRows,
  cleanup,
  sandbox,
  seedAttempt,
  SEED_STAMP,
  type Sandbox,
} from "../../tests/fixtures/capture.ts";
import { fixedClock } from "../core/clock.ts";
import { sha256Hex } from "../store/code-store.ts";
import { parseDetails } from "./capture-input.ts";
import { problemFromText } from "./capture-problem.ts";
import { previousProblem, recordSubmission, type Submission } from "./submit.ts";

afterEach(cleanup);

const NOW = Date.parse(SEED_STAMP);
const CODE = Buffer.from("int main() {}\n");
const SHA = sha256Hex(CODE);

function identity(id: string) {
  return problemFromText(id, {
    compPath: null,
    file: "/tmp/a.cpp",
    readmeUrl: null,
    contest: null,
    known: new Map(),
    previous: null,
  });
}

function submission(fields: Partial<Submission> = {}): Submission {
  return {
    identity: identity("cf:2154B"),
    verdict: "WA",
    code: CODE,
    ext: "cpp",
    language: "C++",
    sourceRef: "contest/189/b.cpp",
    participationId: null,
    details: parseDetails({}),
    ...fields,
  };
}

const record = (box: Sandbox, fields: Partial<Submission> = {}) =>
  recordSubmission(
    { db: box.db, dataDir: box.dataDir, clock: fixedClock(NOW) },
    submission(fields),
  );

describe("submit", () => {
  it("submit given a wrong answer stores the attempt and its code by hash", async () => {
    const box = await sandbox();

    const recorded = await record(box, {
      details: parseDetails({ test: "3", time: "46", memory: "256", msg: "m", note: "n=1" }),
    });

    expect(recorded).toMatchObject({ problemId: "cf:2154B", verdict: "WA", completed: false });
    expect(await attemptRows(box.db)).toMatchObject([
      {
        id: recorded.attemptId,
        problem_id: "cf:2154B",
        origin: "submit",
        verdict: "WA",
        verdict_presumed: 0,
        submitted_at: SEED_STAMP,
        submitted_at_precision: "exact",
        language: "C++",
        code_sha256: SHA,
        code_path: `code/${SHA.slice(0, 2)}/${SHA}.cpp`,
        failed_test: 3,
        time_ms: 46,
        memory_kb: 256,
        message: "m",
        note: "n=1",
        external_id: null,
        source_ref: "contest/189/b.cpp",
        identity_confidence: "exact",
        claimed_verdict: null,
        uncaptured: 0,
        participation_id: null,
      },
    ]);
    expect(readFileSync(join(box.dataDir, `code/${SHA.slice(0, 2)}/${SHA}.cpp`))).toEqual(CODE);
    expect(await box.db.selectFrom("problem").selectAll().executeTakeFirstOrThrow()).toMatchObject({
      id: "cf:2154B",
      metadata_source: "lubu",
    });
  });

  it("submit of the same code twice records two attempts", async () => {
    const box = await sandbox();

    await record(box);
    await record(box);

    expect(await attemptRows(box.db)).toHaveLength(2);
  });

  it("submit of a provisional problem stores its lookup", async () => {
    const box = await sandbox();
    const provisional = {
      ...identity("local:gempro-training-8-a"),
      lookup: {
        site: "gempro",
        method: "gempro" as const,
        contestName: "training 8",
        division: null,
        idx: "A",
        name: null,
      },
    };

    await record(box, { identity: provisional });

    expect(
      await box.db.selectFrom("problem_lookup").selectAll().executeTakeFirstOrThrow(),
    ).toMatchObject({
      problem_id: "local:gempro-training-8-a",
      source: "lubu",
      method: "gempro",
      contest_name: "training 8",
    });
  });

  it("submit of a resolved provisional id follows the alias", async () => {
    const box = await sandbox();
    await seedAttempt(box.db, { problem: "gempro:two-sum", origin: "gempro", externalId: "x" });
    await box.db
      .insertInto("problem_alias")
      .values({
        alias: "local:gempro-training-8-a",
        problem_id: "gempro:two-sum",
        source: "sync-judges",
        created_at: SEED_STAMP,
      })
      .execute();

    const recorded = await record(box, { identity: identity("local:gempro-training-8-a") });

    expect(recorded.problemId).toBe("gempro:two-sum");
  });

  it("submit with a submission id already recorded here is refused", async () => {
    const box = await sandbox();
    const details = parseDetails({ submission: "345" });
    const first = await record(box, { details });

    await expect(record(box, { details })).rejects.toThrow(`#${first.attemptId}`);
    expect(await attemptRows(box.db)).toHaveLength(1);
  });

  it("submit with the id of a submission the sync brought completes that attempt", async () => {
    const box = await sandbox();
    const id = await seedAttempt(box.db, {
      problem: "cf:2154B",
      origin: "cf-api",
      verdict: "TLE",
      at: "2026-12-03T11:00:00.000Z",
      externalId: "345",
      uncaptured: true,
    });

    const recorded = await record(box, {
      details: parseDetails({ submission: "345", note: "n=1", time: "99" }),
    });

    expect(recorded).toMatchObject({ attemptId: id, completed: true, verdict: "TLE" });
    expect(recorded.warnings.join(" ")).toContain("TLE");
    expect(await attemptRows(box.db)).toMatchObject([
      {
        id,
        origin: "submit",
        verdict: "TLE",
        claimed_verdict: "WA",
        submitted_at: "2026-12-03T11:00:00.000Z",
        code_sha256: SHA,
        note: "n=1",
        time_ms: 99,
        external_id: "345",
        uncaptured: 0,
        verified_at: SEED_STAMP,
        source_ref: "contest/189/b.cpp",
      },
    ]);
  });

  it("submit with an id of another judge does not touch that attempt", async () => {
    const box = await sandbox();
    await seedAttempt(box.db, {
      problem: "atcoder:abc1_a",
      origin: "atcoder-api",
      externalId: "9",
    });

    const recorded = await record(box, { details: parseDetails({ submission: "9" }) });

    expect(recorded.completed).toBe(false);
    expect(await attemptRows(box.db)).toHaveLength(2);
  });

  it("previous problem of a file is that of its latest attempt", async () => {
    const box = await sandbox();
    await seedAttempt(box.db, { problem: "cf:1A", sourceRef: "questions/x/main.cpp" });
    await seedAttempt(box.db, { problem: "cf:2A", sourceRef: "questions/x/main.cpp" });

    expect(await previousProblem(box.db, "questions/x/main.cpp")).toBe("cf:2A");
    expect(await previousProblem(box.db, "questions/y/main.cpp")).toBeNull();
  });
});
