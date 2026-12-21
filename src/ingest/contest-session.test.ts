import { afterEach, describe, expect, it } from "vitest";
import {
  ATCODER_CONTEST_URL,
  CF_CONTEST_URL,
  CF_GYM_URL,
  CF_UPPER_HOST_URL,
  cleanup,
  CODECHEF_CONTEST_URL,
  CODECHEF_LOWER_CONTEST_URL,
  CODECHEF_PROBLEM_IN_CONTEST_URL,
  DMOJ_CONTEST_URL,
  DMOJ_WWW_CONTEST_URL,
  GEMPRO_CONTEST_URL,
  KATTIS_OPEN_CONTEST_URL,
  KATTIS_ROOT_CONTEST_URL,
  KATTIS_SUBDOMAIN_CONTEST_URL,
  memoryDb,
  NON_CONTEST_URLS,
  OTHER_URL,
  QOJ_CONTEST_URL,
  QOJ_UPPER_HOST_URL,
  seedAttempt,
  seedProblem,
  SEED_STAMP,
  VJUDGE_CONTEST_URL,
  VJUDGE_HASH_CONTEST_URL,
} from "../../tests/fixtures/capture.ts";
import { manualClock } from "../core/clock.ts";
import {
  contestProblems,
  openContest,
  parseContest,
  startContest,
  stopContest,
} from "./contest-session.ts";

afterEach(cleanup);

const HOUR = 3_600_000;
const NOW = Date.parse(SEED_STAMP);

describe("contest argument", () => {
  it.each<[string, string | undefined, string, string]>([
    ["cf:2154", undefined, "cf:2154", "2154"],
    ["2154", undefined, "cf:2154", "2154"],
    [CF_CONTEST_URL, undefined, "cf:2154", "2154"],
    [CF_GYM_URL, undefined, "cf:106796", "106796"],
    ["atcoder:abc485", undefined, "atcoder:abc485", "abc485"],
    [ATCODER_CONTEST_URL, undefined, "atcoder:abc485", "abc485"],
    [GEMPRO_CONTEST_URL, undefined, "gempro:pratica-3", "pratica-3"],
    ["atcoder beginner contest 485", undefined, "atcoder:abc485", "atcoder beginner contest 485"],
    [
      "gempro training contest 8",
      undefined,
      "local:gempro-training-contest-8",
      "gempro training contest 8",
    ],
    [
      "training contest 8",
      "gempro",
      "local:gempro-training-contest-8",
      "gempro training contest 8",
    ],
    ["Round 1065 Div.3", "cf", "local:codeforces-round-1065-div-3", "codeforces Round 1065 Div.3"],
    ["12", "vjudge", "local:vjudge-12", "vjudge 12"],
    ["Maratona de sábado", undefined, "local:maratona-de-sabado", "Maratona de sábado"],
  ])("contest %s with site %s is %s", (text, site, id, name) => {
    const spec = parseContest(text, site);

    expect([spec.id, spec.site, spec.name]).toEqual([id, id.slice(0, id.indexOf(":")), name]);
  });

  it.each(["", "  ", "!!!", OTHER_URL])("contest %o is refused", (text) => {
    expect(() => parseContest(text)).toThrow("contest");
  });

  it("contest argument parses contest URLs for all supported sites", () => {
    const cases: readonly (readonly [url: string, site: string, code: string])[] = [
      [CF_CONTEST_URL, "cf", "2154"],
      [CF_GYM_URL, "cf", "106796"],
      [CF_UPPER_HOST_URL, "cf", "2154"],
      [ATCODER_CONTEST_URL, "atcoder", "abc485"],
      [GEMPRO_CONTEST_URL, "gempro", "pratica-3"],
      [CODECHEF_CONTEST_URL, "codechef", "DSAMONDAY034"],
      [CODECHEF_LOWER_CONTEST_URL, "codechef", "START268B"],
      [CODECHEF_PROBLEM_IN_CONTEST_URL, "codechef", "START268B"],
      [DMOJ_CONTEST_URL, "dmoj", "ccc25s"],
      [DMOJ_WWW_CONTEST_URL, "dmoj", "dmopc24c1"],
      [VJUDGE_CONTEST_URL, "vjudge", "654321"],
      [VJUDGE_HASH_CONTEST_URL, "vjudge", "654321"],
      [QOJ_CONTEST_URL, "qoj", "1842"],
      [QOJ_UPPER_HOST_URL, "qoj", "1842"],
      [KATTIS_OPEN_CONTEST_URL, "kattis", "naq24"],
      [KATTIS_ROOT_CONTEST_URL, "kattis", "wf2024"],
      [KATTIS_SUBDOMAIN_CONTEST_URL, "kattis", "nac25"],
    ];

    for (const [url, site, code] of cases) {
      const spec = parseContest(url);

      expect(spec, url).toEqual({
        id: `${site}:${code}`,
        site,
        name: code,
        url,
      });
    }
  });

  it("contest argument refuses non-contest URLs on supported sites and unknown hosts", () => {
    for (const url of NON_CONTEST_URLS) {
      expect(() => parseContest(url), url).toThrow("contest");
    }
  });
});

describe("contest session", () => {
  it("contest start records an open participation and the contest", async () => {
    const db = await memoryDb();

    const started = await startContest(db, parseContest("cf:2154"), "virtual", manualClock(NOW));

    expect(started.reopened).toBe(false);
    expect(await openContest(db)).toEqual({
      participationId: started.contest.participationId,
      contestId: "cf:2154",
      name: "2154",
      mode: "virtual",
      startedAt: SEED_STAMP,
    });
    expect(
      await db.selectFrom("participation").selectAll().executeTakeFirstOrThrow(),
    ).toMatchObject({
      contest_id: "cf:2154",
      mode: "virtual",
      started_at: SEED_STAMP,
      captured_start_at: SEED_STAMP,
      captured_end_at: null,
      source: "lubu",
    });
  });

  it("contest start while one is open is refused naming it", async () => {
    const db = await memoryDb();
    const clock = manualClock(NOW);
    await startContest(db, parseContest("cf:2154"), "live", clock);

    await expect(startContest(db, parseContest("cf:2155"), "live", clock)).rejects.toThrow(
      "cf:2154",
    );
    await expect(startContest(db, parseContest("cf:2154"), "live", clock)).rejects.toThrow(
      "lubu contest stop",
    );
  });

  it("contest stop closes it and returns its attempts", async () => {
    const db = await memoryDb();
    const clock = manualClock(NOW);
    const { contest } = await startContest(db, parseContest("cf:2154"), "live", clock);
    const id = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    await db
      .updateTable("attempt")
      .set({ participation_id: contest.participationId })
      .where("id", "=", id)
      .execute();
    clock.advance(2 * HOUR);

    const stopped = await stopContest(db, clock);

    expect(stopped.contest.contestId).toBe("cf:2154");
    expect(stopped.attempts).toEqual([{ id, problemId: "cf:2154B", verdict: "WA" }]);
    expect(await openContest(db)).toBeNull();
    expect(
      await db.selectFrom("participation").select("captured_end_at").executeTakeFirstOrThrow(),
    ).toEqual({ captured_end_at: new Date(NOW + 2 * HOUR).toISOString() });
  });

  it("contest stop without an open contest is refused", async () => {
    const db = await memoryDb();

    await expect(stopContest(db, manualClock(NOW))).rejects.toThrow("no open contest");
  });

  it("contest start again during the same participation reopens it", async () => {
    const db = await memoryDb();
    const clock = manualClock(NOW);
    const first = await startContest(db, parseContest("cf:2154"), "live", clock);
    await stopContest(db, clock);
    clock.advance(HOUR);

    const second = await startContest(db, parseContest("cf:2154"), "live", clock);

    expect(second.reopened).toBe(true);
    expect(second.contest.participationId).toBe(first.contest.participationId);
    expect(await db.selectFrom("participation").selectAll().execute()).toHaveLength(1);
  });

  it("contest start long after or in another mode makes a new participation", async () => {
    const db = await memoryDb();
    const clock = manualClock(NOW);
    await startContest(db, parseContest("cf:2154"), "live", clock);
    await stopContest(db, clock);
    clock.advance(HOUR);
    await startContest(db, parseContest("cf:2154"), "virtual", clock);
    await stopContest(db, clock);
    clock.advance(30 * 24 * HOUR);

    await startContest(db, parseContest("cf:2154"), "live", clock);

    expect(await db.selectFrom("participation").selectAll().execute()).toHaveLength(3);
  });

  it("contest start during a participation the sync brought adopts it", async () => {
    const db = await memoryDb();
    await seedProblem(db, "cf:2154A", { contest: "cf:2154", idx: "A" });
    await db
      .insertInto("participation")
      .values({
        contest_id: "cf:2154",
        mode: "live",
        started_at: new Date(NOW - HOUR).toISOString(),
        source: "cf-api",
        external_id: "2154",
        created_at: SEED_STAMP,
      })
      .execute();

    const started = await startContest(db, parseContest("cf:2154"), "live", manualClock(NOW));

    expect(started.reopened).toBe(true);
    expect(await db.selectFrom("participation").selectAll().execute()).toHaveLength(1);
  });

  it("contest problems are the known ids by letter", async () => {
    const db = await memoryDb();
    await seedProblem(db, "gempro:two-sum", { contest: "gempro:training-8", idx: "b" });
    await seedProblem(db, "gempro:other", { contest: "gempro:training-8" });

    expect(await contestProblems(db, "gempro:training-8")).toEqual(
      new Map([["B", "gempro:two-sum"]]),
    );
  });
});
