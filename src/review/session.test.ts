import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  memoryDb,
  seedAttempt,
  seedCause,
  SEED_STAMP,
} from "../../tests/fixtures/capture.ts";
import { manualClock } from "../core/clock.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { currentCauses } from "./causes.ts";
import { pendingInScope, reviewScope } from "./pending.ts";
import { appendAttemptNote, renderSessionSummary, runReviewSession } from "./session.ts";

afterEach(cleanup);

const TAXONOMY = loadTaxonomy();
const NOW = Date.parse(SEED_STAMP);

function scriptedAsk(answers: string[]) {
  const queue = [...answers];
  const prompts: string[] = [];
  const ask = (prompt: string): Promise<string> => {
    prompts.push(prompt);
    const next = queue.shift();
    if (next === undefined) throw new Error(`unexpected prompt: ${prompt}`);
    return Promise.resolve(next);
  };
  return { ask, prompts };
}

describe("runReviewSession", () => {
  it("review session given a cause and note records each answer immediately", async () => {
    const db = await memoryDb();
    const id1 = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    const id2 = await seedAttempt(db, { problem: "cf:2154B", verdict: "TLE" });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const out: string[] = [];
    const { ask } = scriptedAsk(["ov", "i * i", "wrong-idea", ""]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: (t) => out.push(t) },
      pending,
    );

    expect(summary).toEqual({ saved: 2, skipped: 0, remaining: 0, stopped: false });
    const causes = await currentCauses(db, "failure");
    expect(causes.get(id1)?.cause).toEqual({ nodeId: "pit-overflow", code: null });
    expect(causes.get(id1)?.note).toBe("i * i");
    expect(causes.get(id2)?.cause).toEqual({ nodeId: null, code: "wrong-idea" });
    expect(causes.get(id2)?.note).toBeNull();
    expect(out.join("")).toContain(`#${id1}  `);
    expect(out.join("")).toContain(`#${id2}  `);
  });

  it("review session given enter skips without writing", async () => {
    const db = await memoryDb();
    await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const { ask } = scriptedAsk([""]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: () => {} },
      pending,
    );

    expect(summary).toEqual({ saved: 0, skipped: 1, remaining: 1, stopped: false });
    expect(await currentCauses(db, "failure")).toEqual(new Map());
  });

  it("review session given question mark lists active causes and asks again", async () => {
    const db = await memoryDb();
    const id = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const out: string[] = [];
    const { ask, prompts } = scriptedAsk(["?", "misread", ""]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: (t) => out.push(t) },
      pending,
    );

    expect(summary).toEqual({ saved: 1, skipped: 0, remaining: 0, stopped: false });
    expect(prompts).toHaveLength(3);
    const text = out.join("");
    expect(text).toContain("misread");
    expect(text).toContain("pit-overflow");
    expect((await currentCauses(db, "failure")).get(id)?.cause).toEqual({
      nodeId: null,
      code: "misread",
    });
  });

  it("review session given invalid or ambiguous input reports it and asks again", async () => {
    const db = await memoryDb();
    const id = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const out: string[] = [];
    const { ask, prompts } = scriptedAsk(["nope", "o", "off-by-one", "loop"]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: (t) => out.push(t) },
      pending,
    );

    expect(summary).toEqual({ saved: 1, skipped: 0, remaining: 0, stopped: false });
    expect(prompts).toHaveLength(4);
    const text = out.join("");
    expect(text).toContain('unknown cause "nope"');
    expect(text).toContain('ambiguous cause "o": pit-overflow, pit-off-by-one');
    expect((await currentCauses(db, "failure")).get(id)?.cause).toEqual({
      nodeId: "pit-off-by-one",
      code: null,
    });
  });

  it("review session given q stops and keeps earlier answers", async () => {
    const db = await memoryDb();
    const id1 = await seedAttempt(db, { problem: "cf:2154B", verdict: "WA" });
    const id2 = await seedAttempt(db, { problem: "cf:2154B", verdict: "RE" });
    const id3 = await seedAttempt(db, { problem: "cf:2154B", verdict: "TLE" });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const { ask } = scriptedAsk(["misread", "", "q"]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: () => {} },
      pending,
    );

    expect(summary).toEqual({ saved: 1, skipped: 0, remaining: 2, stopped: true });
    const causes = await currentCauses(db, "failure");
    expect(causes.has(id1)).toBe(true);
    expect(causes.has(id2)).toBe(false);
    expect(causes.has(id3)).toBe(false);
  });

  it("review session given a non-failure pending item asks only for a note and keeps uncaptured", async () => {
    const db = await memoryDb();
    const uncaptured = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      uncaptured: true,
    });
    const diverged = await seedAttempt(db, { problem: "cf:2154B", verdict: "AC" });
    await db
      .updateTable("attempt")
      .set({ claimed_verdict: "WA" })
      .where("id", "=", diverged)
      .execute();
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const { ask, prompts } = scriptedAsk(["forgot to submit locally", ""]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: () => {} },
      pending,
    );

    expect(summary).toEqual({ saved: 1, skipped: 1, remaining: 1, stopped: false });
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain("note");
    expect(prompts[0]).not.toContain("cause");

    const rows = await db
      .selectFrom("attempt")
      .select(["id", "note", "uncaptured"])
      .where("id", "in", [uncaptured, diverged])
      .orderBy("id")
      .execute();
    expect(rows).toEqual([
      { id: uncaptured, note: "forgot to submit locally", uncaptured: 1 },
      { id: diverged, note: null, uncaptured: 0 },
    ]);
    expect(await currentCauses(db, "failure")).toEqual(new Map());
  });

  it("review session given q on a non-failure pending item stops without saving", async () => {
    const db = await memoryDb();
    const uncaptured = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      uncaptured: true,
    });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const { ask } = scriptedAsk(["q"]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: () => {} },
      pending,
    );

    expect(summary).toEqual({ saved: 0, skipped: 0, remaining: 1, stopped: true });
    const row = await db
      .selectFrom("attempt")
      .select(["note", "uncaptured"])
      .where("id", "=", uncaptured)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ note: null, uncaptured: 1 });
  });

  it("review session given a failure and AC asks for fix with the failure cause as default", async () => {
    const db = await memoryDb();
    const fail = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    const ac = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const out: string[] = [];
    const { ask, prompts } = scriptedAsk(["ov", "i * i", "wrong-idea", "rethought"]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: (t) => out.push(t) },
      pending,
    );

    expect(summary).toEqual({ saved: 2, skipped: 0, remaining: 0, stopped: false });
    expect(prompts[0]).toContain("cause");
    expect(prompts[2]).toContain("fix");
    expect(prompts[2]).toContain("pit-overflow");
    expect(prompts[2]).toContain("=");
    expect((await currentCauses(db, "failure")).get(fail)?.cause).toEqual({
      nodeId: "pit-overflow",
      code: null,
    });
    expect((await currentCauses(db, "fix")).get(ac)?.cause).toEqual({
      nodeId: null,
      code: "wrong-idea",
    });
    expect((await currentCauses(db, "fix")).get(ac)?.note).toBe("rethought");
  });

  it("review session given equals accepts the default fix cause", async () => {
    const db = await memoryDb();
    await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    const ac = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const { ask } = scriptedAsk(["misread", "", "=", "re-read constraints"]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: () => {} },
      pending,
    );

    expect(summary).toEqual({ saved: 2, skipped: 0, remaining: 0, stopped: false });
    expect((await currentCauses(db, "fix")).get(ac)?.cause).toEqual({
      nodeId: null,
      code: "misread",
    });
    expect((await currentCauses(db, "fix")).get(ac)?.note).toBe("re-read constraints");
  });

  it("review session given equals with no prior failure cause explains and asks again", async () => {
    const db = await memoryDb();
    await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    const ac = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });
    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const out: string[] = [];
    const { ask, prompts } = scriptedAsk(["", "=", "ov", ""]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: (t) => out.push(t) },
      pending,
    );

    expect(summary).toEqual({ saved: 1, skipped: 1, remaining: 1, stopped: false });
    expect(prompts[1]).not.toContain("=");
    expect(out.join("")).toContain("no default cause");
    expect((await currentCauses(db, "fix")).get(ac)?.cause).toEqual({
      nodeId: "pit-overflow",
      code: null,
    });
    expect((await currentCauses(db, "fix")).get(ac)?.note).toBeNull();
  });

  it("review session given enter question mark invalid or q on fix follows T12c rules", async () => {
    const db = await memoryDb();
    await seedAttempt(db, {
      problem: "cf:2154A",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    await seedAttempt(db, {
      problem: "cf:2154A",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });
    await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:06:00.000Z",
    });
    await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:07:00.000Z",
    });
    const scopeA = await reviewScope(db, "cf:2154A");
    const scopeB = await reviewScope(db, "cf:2154B");
    if (scopeA === null || scopeB === null) throw new Error("scope missing");
    const pending = [...(await pendingInScope(db, scopeA)), ...(await pendingInScope(db, scopeB))];
    const out: string[] = [];
    // Skip A WA, on A AC ask ?, bad, skip; on B WA skip, on B AC quit.
    const { ask } = scriptedAsk(["", "?", "nope", "", "", "q"]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: (t) => out.push(t) },
      pending,
    );

    expect(summary).toEqual({ saved: 0, skipped: 3, remaining: 4, stopped: true });
    expect(out.join("")).toContain("causes:");
    expect(out.join("")).toContain('unknown cause "nope"');
    expect(await currentCauses(db, "fix")).toEqual(new Map());
  });

  it("review session given a failure cause recorded earlier offers it as default for the AC", async () => {
    const db = await memoryDb();
    const fail1 = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    const fail2 = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "TLE",
      at: "2026-12-01T10:02:00.000Z",
    });
    const ac = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });
    await seedCause(db, fail1, { code: "misread" });
    await seedCause(db, fail2, { code: "implementation" });
    // An unrelated problem's newer failure cause must not become the default for cf:2154B.
    const other = await seedAttempt(db, {
      problem: "cf:2154A",
      verdict: "WA",
      at: "2026-12-01T10:03:00.000Z",
    });
    await seedCause(db, other, { code: "wrong-idea" });

    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const { ask, prompts } = scriptedAsk(["=", ""]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: () => {} },
      pending,
    );

    expect(summary).toEqual({ saved: 1, skipped: 0, remaining: 0, stopped: false });
    expect(prompts[0]).toContain("implementation");
    expect((await currentCauses(db, "fix")).get(ac)?.cause).toEqual({
      nodeId: null,
      code: "implementation",
    });
  });

  it("review session given corrected and differently dated failure causes offers the newest one", async () => {
    const db = await memoryDb();
    const fail1 = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    const fail2 = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "TLE",
      at: "2026-12-01T10:02:00.000Z",
    });
    const fail3 = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "RE",
      at: "2026-12-01T10:03:00.000Z",
    });
    const ac = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
    });
    // fail3 gets an older timestamp; fail1 is inserted first, fail2 second at T2,
    // and fail1 is corrected at T2 with a higher id.
    await seedCause(db, fail3, { code: "unknown", at: "2026-12-01T09:00:00.000Z" });
    await seedCause(db, fail1, { code: "misread", at: "2026-12-01T10:00:00.000Z" });
    await seedCause(db, fail2, { code: "wrong-idea", at: "2026-12-01T12:00:00.000Z" });
    await seedCause(db, fail1, { node: "pit-overflow", at: "2026-12-01T12:00:00.000Z" });

    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const { ask, prompts } = scriptedAsk(["=", ""]);

    await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: () => {} },
      pending,
    );

    expect(prompts[0]).toContain("pit-overflow");
    expect((await currentCauses(db, "fix")).get(ac)?.cause).toEqual({
      nodeId: "pit-overflow",
      code: null,
    });
  });

  it("review session given an uncaptured AC with fix asks for fix first", async () => {
    const db = await memoryDb();
    const fail = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "WA",
      at: "2026-12-01T10:00:00.000Z",
    });
    const ac = await seedAttempt(db, {
      problem: "cf:2154B",
      verdict: "AC",
      at: "2026-12-01T10:05:00.000Z",
      uncaptured: true,
    });
    await seedCause(db, fail, { code: "unknown" });

    const scope = await reviewScope(db, "cf:2154B");
    if (scope === null) throw new Error("scope missing");
    const pending = await pendingInScope(db, scope);
    const { ask, prompts } = scriptedAsk(["=", ""]);

    const summary = await runReviewSession(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW), ask, out: () => {} },
      pending,
    );

    expect(summary).toEqual({ saved: 1, skipped: 0, remaining: 0, stopped: false });
    expect(prompts[0]).toContain("fix");
    expect((await currentCauses(db, "fix")).get(ac)?.cause).toEqual({
      nodeId: null,
      code: "unknown",
    });
  });
});

describe("appendAttemptNote", () => {
  it("appendAttemptNote preserves an existing note", async () => {
    const db = await memoryDb();
    const id = await seedAttempt(db, { problem: "cf:2154B", verdict: "AC", uncaptured: true });
    await appendAttemptNote(db, id, "first");
    await appendAttemptNote(db, id, "second");

    const row = await db
      .selectFrom("attempt")
      .select(["note", "uncaptured"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ note: "first; second", uncaptured: 1 });
  });
});

describe("renderSessionSummary", () => {
  it("renderSessionSummary formats saved skipped and remaining counts", () => {
    expect(renderSessionSummary({ saved: 1, skipped: 2, remaining: 3, stopped: false })).toBe(
      "review summary: 1 saved, 2 skipped, 3 remaining\n",
    );
    expect(renderSessionSummary({ saved: 0, skipped: 0, remaining: 1, stopped: true })).toBe(
      "review stopped: 0 saved, 0 skipped, 1 remaining\n",
    );
  });
});
