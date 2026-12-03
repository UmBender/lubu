import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  attemptRows,
  cleanup,
  memoryDb,
  seedAttempt,
  seedProblem,
} from "../../tests/fixtures/capture.ts";
import { fixtureHttp } from "../../tests/fixtures/judges.ts";
import { fixedClock } from "../core/clock.ts";
import { parseContest, startContest } from "../ingest/contest-session.ts";
import type { Database } from "../store/schema.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { renderSyncSummary } from "./report.ts";
import { syncJudges, type SourceId } from "./sync.ts";

afterEach(cleanup);

const NOW = Date.UTC(2026, 11, 3, 12);
const TAXONOMY = loadTaxonomy();
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);

function sync(db: Kysely<Database>, sources: SourceId[], captureSince: string | null) {
  return syncJudges({
    db,
    http: fixtureHttp(),
    clock: fixedClock(NOW),
    taxonomy: TAXONOMY,
    handles: { codeforces: "lubu-owner", atcoder: "lubu-owner" },
    gempro: { token: "fixture-token" },
    captureSince,
    sources,
  });
}

/** My records of the two submissions of 1110C, each a minute after the judge. */
async function seed1110C(db: Kysely<Database>): Promise<number[]> {
  return [
    await seedAttempt(db, { problem: "cf:1110C", verdict: "TLE", at: iso(1790109782) }),
    await seedAttempt(db, { problem: "cf:1110C", verdict: "AC", at: iso(1790110713) }),
  ];
}

describe("judge sync with local attempts", () => {
  it("sync completes my attempts instead of adding their submissions", async () => {
    const db = await memoryDb();
    const [wrong, right] = await seed1110C(db);

    const report = await sync(db, ["codeforces"], iso(1_700_000_000));

    expect(report.sources[0]).toMatchObject({ status: "ok", attemptsAdded: 9, attemptsLinked: 2 });
    const rows = await attemptRows(db);
    expect(rows).toHaveLength(11);
    expect(rows.find((a) => a.id === wrong)).toMatchObject({
      origin: "submit",
      verdict: "WA",
      claimed_verdict: "TLE",
      external_id: "391709468",
      failed_test: 3,
      time_ms: 31,
    });
    expect(rows.find((a) => a.id === right)).toMatchObject({
      verdict: "AC",
      claimed_verdict: "AC",
      external_id: "391710201",
    });
    expect(rows.filter((a) => a.origin === "cf-api" && a.uncaptured === 1)).not.toHaveLength(0);
    expect(renderSyncSummary(report)).toContain("2 completed my attempts");
  });

  it("sync twice with local attempts changes nothing the second time", async () => {
    const db = await memoryDb();
    await seed1110C(db);
    await startContest(db, parseContest("cf:2102"), "virtual", fixedClock(1752052020 * 1000));
    await sync(db, ["codeforces", "atcoder", "gempro"], iso(1_700_000_000));
    const dump = async () => [
      await attemptRows(db),
      await db.selectFrom("participation").selectAll().orderBy("id").execute(),
    ];
    const first = await dump();

    const second = await sync(db, ["codeforces", "atcoder", "gempro"], iso(1_700_000_000));

    expect(await dump()).toEqual(first);
    expect(second.sources.map((s) => [s.attemptsAdded, s.participationsAdded])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(second.sources.map((s) => s.attemptsLinked)).toEqual([undefined, undefined, undefined]);
  });

  it("sync without a capture date imports history as before", async () => {
    const db = await memoryDb();

    const report = await sync(db, ["codeforces"], null);

    expect(report.sources[0]?.attemptsAdded).toBe(11);
    expect((await attemptRows(db)).filter((a) => a.uncaptured === 1)).toEqual([]);
  });

  it("sync reuses the participation of my virtual codeforces contest", async () => {
    const db = await memoryDb();
    const startedAt = iso(1752052020);
    const { contest } = await startContest(
      db,
      parseContest("cf:2102"),
      "virtual",
      fixedClock(1752052020 * 1000),
    );

    await sync(db, ["codeforces"], startedAt);

    const participations = await db
      .selectFrom("participation")
      .selectAll()
      .where("contest_id", "=", "cf:2102")
      .execute();
    expect(participations).toMatchObject([
      {
        id: contest.participationId,
        source: "lubu",
        external_id: "2102",
        started_at: startedAt,
      },
    ]);
    const linked = (await attemptRows(db)).filter((a) => a.problem_id.startsWith("cf:2102"));
    expect(linked.map((a) => a.participation_id)).toEqual([
      contest.participationId,
      contest.participationId,
    ]);
  });

  it("sync reuses the participation of my gempro contest", async () => {
    const db = await memoryDb();
    const clock = fixedClock(Date.parse("2026-11-23T18:05:00.000Z"));
    const { contest } = await startContest(db, parseContest("gempro:pratica-3"), "live", clock);
    const mine = await seedAttempt(db, {
      problem: "gempro:pratica-3-f",
      at: "2026-11-23T18:30:00.000Z",
    });

    await sync(db, ["gempro"], "2026-11-23T00:00:00.000Z");

    const participations = await db.selectFrom("participation").selectAll().execute();
    expect(participations).toMatchObject([{ id: contest.participationId, source: "lubu" }]);
    expect((await attemptRows(db)).find((a) => a.id === mine)).toMatchObject({
      external_id: "5d0f2bff-6f1e-4ae2-af3f-de3dd9331506",
      participation_id: contest.participationId,
    });
  });

  it("resolving a provisional keeps my attempt and drops the derived copy", async () => {
    const db = await memoryDb();
    const local = "local:cf-round-1065-div-3-a";
    await seedAttempt(db, { problem: local, origin: "submit", sha: SHA_A, at: iso(1_000) });
    await seedAttempt(db, { problem: local, origin: "comp", sha: SHA_B });
    await db
      .insertInto("problem_lookup")
      .values({
        problem_id: local,
        source: "lubu",
        site: "cf",
        method: "cf-round",
        contest_name: "codeforces round 1065 div.3",
        division: "3",
        idx: "A",
        created_at: iso(0),
      })
      .execute();
    await seedProblem(db, "cf:2171A");
    await seedAttempt(db, { problem: "cf:2171A", origin: "comp", sha: SHA_A });
    await seedAttempt(db, { problem: "cf:2171A", origin: "submit", sha: SHA_B, at: iso(2_000) });

    await sync(db, ["codeforces"], null);

    const rows = (await attemptRows(db)).filter((a) => a.problem_id === "cf:2171A");
    expect(rows.map((a) => [a.origin, a.code_sha256]).sort()).toEqual([
      ["comp", SHA_A],
      ["submit", SHA_A],
      ["submit", SHA_B],
    ]);
  });
});
