import type { Kysely } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cleanup,
  memoryDb,
  seedAgentRun,
  seedProblem,
  SEED_STAMP,
} from "../../tests/fixtures/capture.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import {
  clearManualLabels,
  labelsBySource,
  ManualLabelError,
  replaceManualLabels,
  requireProblem,
  validateManualLabels,
} from "./manual-labels.ts";
import type { Database } from "./schema.ts";

afterEach(cleanup);

const taxonomy = loadTaxonomy();
const NOW = "2026-12-16T12:00:00.000Z";
const PROBLEM = "cf:2154B";

/** The real taxonomy with `ternary-search` retired in favour of `binary-search`. */
function withDeprecated(): Taxonomy {
  const nodes = new Map(taxonomy.nodes);
  const node = nodes.get("ternary-search");
  if (node === undefined) throw new Error("the taxonomy lost ternary-search");
  nodes.set("ternary-search", { ...node, deprecated: true, replacedBy: "binary-search" });
  return { ...taxonomy, nodes };
}

const set = (primary: string[], secondary: string[] = []) => ({ primary, secondary });

describe("validateManualLabels", () => {
  it("validateManualLabels given a valid set returns no reason", () => {
    // Act
    const reasons = validateManualLabels(
      taxonomy,
      set(["binary-search", "idea-monotonicity", "pit-off-by-one"], ["two-pointers"]),
    );

    // Assert
    expect(reasons).toEqual([]);
  });

  it("validateManualLabels names an unknown node", () => {
    // Act
    const reasons = validateManualLabels(taxonomy, set(["binary-search"], ["no-such-node"]));

    // Assert
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("no-such-node");
  });

  it("validateManualLabels accepts three primaries per dimension and refuses a fourth", () => {
    // Arrange
    const three = ["binary-search", "two-pointers", "prefix-sums"];

    // Act
    const ok = validateManualLabels(taxonomy, set(three));
    const bad = validateManualLabels(taxonomy, set([...three, "bitset-speedup"]));

    // Assert
    expect(ok).toEqual([]);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain("subject");
    expect(bad[0]).toContain("4");
  });

  it("validateManualLabels counts the primaries of each dimension apart", () => {
    // Arrange
    const primary = [
      "binary-search",
      "two-pointers",
      "prefix-sums",
      "idea-parity",
      "idea-invariant",
      "idea-small-cases",
      "pit-overflow",
      "pit-off-by-one",
      "pit-edge-cases",
    ];

    // Act
    const reasons = validateManualLabels(taxonomy, set(primary));

    // Assert
    expect(reasons).toEqual([]);
  });

  it("validateManualLabels refuses an ancestor and a descendant as primaries, in either order", () => {
    // Act
    const down = validateManualLabels(taxonomy, set(["sorting", "coordinate-compression"]));
    const up = validateManualLabels(taxonomy, set(["coordinate-compression", "sorting"]));

    // Assert
    for (const reasons of [down, up]) {
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toContain("sorting");
      expect(reasons[0]).toContain("coordinate-compression");
    }
  });

  it("validateManualLabels accepts an ancestor as a secondary", () => {
    // Act
    const reasons = validateManualLabels(
      taxonomy,
      set(["coordinate-compression"], ["sorting", "sorting-searching"]),
    );

    // Assert
    expect(reasons).toEqual([]);
  });

  it("validateManualLabels refuses a repeated node, also across primary and secondary", () => {
    // Act
    const twice = validateManualLabels(taxonomy, set(["binary-search", "binary-search"]));
    const across = validateManualLabels(taxonomy, set(["binary-search"], ["binary-search"]));

    // Assert
    for (const reasons of [twice, across]) {
      expect(reasons).toHaveLength(1);
      expect(reasons[0]).toContain("binary-search");
    }
  });

  it("validateManualLabels refuses a deprecated node and names its replacement", () => {
    // Act
    const reasons = validateManualLabels(withDeprecated(), set([], ["ternary-search"]));

    // Assert
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("ternary-search");
    expect(reasons[0]).toContain("binary-search");
  });

  it("validateManualLabels refuses a deprecated node that has no replacement", () => {
    // Arrange
    const nodes = new Map(taxonomy.nodes);
    const node = nodes.get("ternary-search");
    if (node === undefined) throw new Error("the taxonomy lost ternary-search");
    nodes.set("ternary-search", { ...node, deprecated: true, replacedBy: null });

    // Act
    const reasons = validateManualLabels({ ...taxonomy, nodes }, set(["ternary-search"]));

    // Assert
    expect(reasons).toEqual(["ternary-search is deprecated"]);
  });

  it("validateManualLabels lists every reason", () => {
    // Act
    const reasons = validateManualLabels(
      taxonomy,
      set(["nope-1", "sorting", "coordinate-compression"], ["nope-2"]),
    );

    // Assert
    expect(reasons).toHaveLength(3);
    expect(reasons.join("\n")).toContain("nope-1");
    expect(reasons.join("\n")).toContain("nope-2");
  });
});

let db: Kysely<Database>;

beforeEach(async () => {
  db = await memoryDb();
  await seedProblem(db, PROBLEM);
});

async function seedOther(problem = PROBLEM): Promise<void> {
  const run = await seedAgentRun(db);
  await db
    .insertInto("problem_label")
    .values([
      {
        problem_id: problem,
        node_id: "greedy",
        role: "primary",
        confidence: 0.8,
        source: "agent",
        source_detail: null,
        agent_run_id: run,
        taxonomy_version: 1,
        created_at: SEED_STAMP,
      },
      {
        problem_id: problem,
        node_id: "binary-search",
        role: "secondary",
        confidence: 0.5,
        source: "judge-tag",
        source_detail: "binary search",
        agent_run_id: null,
        taxonomy_version: 1,
        created_at: SEED_STAMP,
      },
    ])
    .execute();
}

const options = { taxonomy, now: NOW };

describe("replaceManualLabels", () => {
  it("replaceManualLabels writes primary and secondary manual rows with confidence 1 and the taxonomy version", async () => {
    // Act
    const result = await replaceManualLabels(
      db,
      PROBLEM,
      set(["dp-classic", "idea-parity"], ["greedy"]),
      options,
    );

    // Assert
    expect(result).toEqual({ added: 3, removed: 0 });
    const rows = await db
      .selectFrom("problem_label")
      .select([
        "problem_id",
        "node_id",
        "role",
        "confidence",
        "source",
        "source_detail",
        "agent_run_id",
        "taxonomy_version",
        "created_at",
      ])
      .orderBy("node_id")
      .execute();
    expect(rows).toEqual([
      {
        problem_id: PROBLEM,
        node_id: "dp-classic",
        role: "primary",
        confidence: 1,
        source: "manual",
        source_detail: null,
        agent_run_id: null,
        taxonomy_version: taxonomy.version,
        created_at: NOW,
      },
      {
        problem_id: PROBLEM,
        node_id: "greedy",
        role: "secondary",
        confidence: 1,
        source: "manual",
        source_detail: null,
        agent_run_id: null,
        taxonomy_version: taxonomy.version,
        created_at: NOW,
      },
      {
        problem_id: PROBLEM,
        node_id: "idea-parity",
        role: "primary",
        confidence: 1,
        source: "manual",
        source_detail: null,
        agent_run_id: null,
        taxonomy_version: taxonomy.version,
        created_at: NOW,
      },
    ]);
  });

  it("replaceManualLabels replaces the earlier manual labels and keeps the other sources", async () => {
    // Arrange
    await seedOther();
    await replaceManualLabels(db, PROBLEM, set(["dp-classic"], ["greedy"]), options);

    // Act
    const result = await replaceManualLabels(db, PROBLEM, set(["binary-search"]), options);

    // Assert
    expect(result).toEqual({ added: 1, removed: 2 });
    const labels = await labelsBySource(db, PROBLEM);
    expect(labels.manual).toEqual([{ role: "primary", node: "binary-search", confidence: 1 }]);
    expect(labels.agent).toEqual([{ role: "primary", node: "greedy", confidence: 0.8 }]);
    expect(labels["judge-tag"]).toEqual([
      { role: "secondary", node: "binary-search", confidence: 0.5 },
    ]);
  });

  it("replaceManualLabels rewrites only the rows that changed", async () => {
    // Arrange
    await replaceManualLabels(db, PROBLEM, set(["dp-classic"], ["greedy"]), options);
    const before = await db.selectFrom("problem_label").selectAll().orderBy("node_id").execute();

    // Act
    const result = await replaceManualLabels(db, PROBLEM, set(["dp-classic"], ["two-pointers"]), {
      taxonomy,
      now: "2027-01-01T00:00:00.000Z",
    });

    // Assert
    expect(result).toEqual({ added: 1, removed: 1 });
    const after = await db.selectFrom("problem_label").selectAll().orderBy("node_id").execute();
    expect(after.find((r) => r.node_id === "dp-classic")).toEqual(
      before.find((r) => r.node_id === "dp-classic"),
    );
    expect(after.find((r) => r.node_id === "two-pointers")?.created_at).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });

  it("replaceManualLabels changes the role of a node that moves between the lists", async () => {
    // Arrange
    await replaceManualLabels(db, PROBLEM, set(["dp-classic"]), options);

    // Act
    const result = await replaceManualLabels(db, PROBLEM, set([], ["dp-classic"]), options);

    // Assert
    expect(result).toEqual({ added: 1, removed: 1 });
    expect((await labelsBySource(db, PROBLEM)).manual).toEqual([
      { role: "secondary", node: "dp-classic", confidence: 1 },
    ]);
  });

  it("replaceManualLabels given an invalid set throws and writes nothing", async () => {
    // Arrange
    await replaceManualLabels(db, PROBLEM, set(["dp-classic"]), options);

    // Act
    const attempt = replaceManualLabels(
      db,
      PROBLEM,
      set(["binary-search", "no-such-node"]),
      options,
    );

    // Assert
    await expect(attempt).rejects.toThrow(ManualLabelError);
    await expect(attempt).rejects.toThrow(/no-such-node/);
    expect((await labelsBySource(db, PROBLEM)).manual).toEqual([
      { role: "primary", node: "dp-classic", confidence: 1 },
    ]);
  });
});

describe("clearManualLabels", () => {
  it("clearManualLabels deletes only the manual labels", async () => {
    // Arrange
    await seedOther();
    await replaceManualLabels(db, PROBLEM, set(["dp-classic"], ["two-pointers"]), options);
    await seedProblem(db, "cf:1A");
    await replaceManualLabels(db, "cf:1A", set(["greedy"]), options);

    // Act
    const removed = await clearManualLabels(db, PROBLEM);

    // Assert
    expect(removed).toBe(2);
    const labels = await labelsBySource(db, PROBLEM);
    expect(labels.manual).toEqual([]);
    expect(labels.agent).toHaveLength(1);
    expect(labels["judge-tag"]).toHaveLength(1);
    expect((await labelsBySource(db, "cf:1A")).manual).toHaveLength(1);
  });

  it("clearManualLabels given a problem without manual labels returns zero", async () => {
    // Act
    const removed = await clearManualLabels(db, PROBLEM);

    // Assert
    expect(removed).toBe(0);
  });
});

describe("labelsBySource", () => {
  it("labelsBySource groups the labels of a problem by source", async () => {
    // Arrange
    await seedOther();
    await replaceManualLabels(
      db,
      PROBLEM,
      set(["two-pointers", "dp-classic"], ["greedy"]),
      options,
    );

    // Act
    const labels = await labelsBySource(db, PROBLEM);

    // Assert
    expect(labels.manual).toEqual([
      { role: "primary", node: "dp-classic", confidence: 1 },
      { role: "primary", node: "two-pointers", confidence: 1 },
      { role: "secondary", node: "greedy", confidence: 1 },
    ]);
    expect(labels.agent).toEqual([{ role: "primary", node: "greedy", confidence: 0.8 }]);
    expect(labels["judge-tag"]).toEqual([
      { role: "secondary", node: "binary-search", confidence: 0.5 },
    ]);
  });

  it("labelsBySource given a problem without labels returns empty lists", async () => {
    // Act
    const labels = await labelsBySource(db, PROBLEM);

    // Assert
    expect(labels).toEqual({ manual: [], agent: [], "judge-tag": [] });
  });
});

describe("requireProblem", () => {
  it("requireProblem given a known problem resolves", async () => {
    // Act and Assert
    await expect(requireProblem(db, PROBLEM)).resolves.toBeUndefined();
  });

  it("requireProblem given an unknown problem throws and names it", async () => {
    // Act
    const attempt = requireProblem(db, "cf:999Z");

    // Assert
    await expect(attempt).rejects.toThrow(ManualLabelError);
    await expect(attempt).rejects.toThrow(/cf:999Z/);
  });
});
