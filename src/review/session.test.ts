import { afterEach, describe, expect, it } from "vitest";
import { cleanup, memoryDb, seedAttempt, SEED_STAMP } from "../../tests/fixtures/capture.ts";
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
