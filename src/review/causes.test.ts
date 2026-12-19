import { afterEach, describe, expect, it } from "vitest";
import { cleanup, memoryDb, seedAttempt, seedCause } from "../../tests/fixtures/capture.ts";
import { manualClock } from "../core/clock.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { currentCauses, parseCause, recordCause } from "./causes.ts";

afterEach(cleanup);

const TAXONOMY = loadTaxonomy();
const NOW = Date.UTC(2026, 11, 16, 12);
const PROBLEM = "cf:2154B";

/** The real taxonomy with `pit-overflow` deprecated. */
function withDeprecated(): Taxonomy {
  const nodes = new Map(TAXONOMY.nodes);
  const node = nodes.get("pit-overflow");
  if (node === undefined) throw new Error("pit-overflow is missing");
  nodes.set(node.id, { ...node, deprecated: true, replacedBy: "pit-precision" });
  return { ...TAXONOMY, nodes };
}

describe("parseCause", () => {
  it.each(["misread", "wrong-idea", "implementation", "unknown"])(
    "parseCause given a fixed code returns the code (%s)",
    (code) => {
      expect(parseCause(code, TAXONOMY)).toEqual({ nodeId: null, code });
    },
  );

  it("parseCause given a pitfall returns the node", () => {
    expect(parseCause("pit-overflow", TAXONOMY)).toEqual({ nodeId: "pit-overflow", code: null });
  });

  it.each(["", "Misread", "tired", "pit-nope", "dijkstra", "idea-two-pointers", "toString"])(
    "parseCause given anything else throws (%j)",
    (text) => {
      expect(() => parseCause(text, TAXONOMY)).toThrow(
        `unknown cause "${text}": use a pit-* node or misread, wrong-idea, implementation, unknown`,
      );
    },
  );

  it("parseCause given a deprecated pitfall names its replacement", () => {
    expect(() => parseCause("pit-overflow", withDeprecated())).toThrow(
      "pit-overflow is deprecated (use pit-precision)",
    );
  });
});

describe("recordCause", () => {
  it("recordCause given an unknown cause writes nothing", async () => {
    const db = await memoryDb();
    const attemptId = await seedAttempt(db, { problem: PROBLEM, verdict: "WA" });

    const run = recordCause(
      { db, taxonomy: TAXONOMY, clock: manualClock(NOW) },
      { attemptId, role: "failure", cause: "dijkstra", note: null },
    );

    await expect(run).rejects.toThrow('unknown cause "dijkstra"');
    expect(await db.selectFrom("attempt_cause").selectAll().execute()).toEqual([]);
  });

  it("recordCause given a correction keeps both rows and the newest counts", async () => {
    // Arrange
    const db = await memoryDb();
    const attemptId = await seedAttempt(db, { problem: PROBLEM, verdict: "WA" });
    const clock = manualClock(NOW);
    const deps = { db, taxonomy: TAXONOMY, clock };

    // Act: the last two answers share the instant, so the id decides
    const first = await recordCause(deps, {
      attemptId,
      role: "failure",
      cause: "unknown",
      note: null,
    });
    clock.advance(1000);
    const second = await recordCause(deps, {
      attemptId,
      role: "failure",
      cause: "misread",
      note: "n is even",
    });
    const third = await recordCause(deps, {
      attemptId,
      role: "failure",
      cause: "pit-overflow",
      note: "i * i",
    });

    // Assert
    expect(await db.selectFrom("attempt_cause").selectAll().orderBy("id").execute()).toEqual([
      {
        id: first,
        attempt_id: attemptId,
        role: "failure",
        node_id: null,
        code: "unknown",
        note: null,
        created_at: "2026-12-16T12:00:00.000Z",
      },
      {
        id: second,
        attempt_id: attemptId,
        role: "failure",
        node_id: null,
        code: "misread",
        note: "n is even",
        created_at: "2026-12-16T12:00:01.000Z",
      },
      {
        id: third,
        attempt_id: attemptId,
        role: "failure",
        node_id: "pit-overflow",
        code: null,
        note: "i * i",
        created_at: "2026-12-16T12:00:01.000Z",
      },
    ]);
    expect(await currentCauses(db, "failure")).toEqual(
      new Map([
        [
          attemptId,
          {
            id: third,
            attemptId,
            role: "failure",
            cause: { nodeId: "pit-overflow", code: null },
            note: "i * i",
            createdAt: "2026-12-16T12:00:01.000Z",
          },
        ],
      ]),
    );
  });
});

describe("currentCauses", () => {
  it("currentCauses keeps the roles apart", async () => {
    const db = await memoryDb();
    const failed = await seedAttempt(db, { problem: PROBLEM, verdict: "WA" });
    const solved = await seedAttempt(db, { problem: PROBLEM });
    await seedCause(db, failed, { role: "failure", code: "wrong-idea" });
    await seedCause(db, solved, { role: "fix", node: "pit-overflow" });

    const failures = await currentCauses(db, "failure");
    const fixes = await currentCauses(db, "fix");

    expect([...failures].map(([id, c]) => [id, c.cause])).toEqual([
      [failed, { nodeId: null, code: "wrong-idea" }],
    ]);
    expect([...fixes].map(([id, c]) => [id, c.cause])).toEqual([
      [solved, { nodeId: "pit-overflow", code: null }],
    ]);
  });
});
