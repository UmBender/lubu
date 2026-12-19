import fc from "fast-check";
import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cleanup,
  memoryDb,
  seedAgentRun,
  seedProblem,
  SEED_STAMP,
} from "../../tests/fixtures/capture.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { labelsBySource, replaceManualLabels, validateManualLabels } from "./manual-labels.ts";
import type { Database } from "./schema.ts";

const taxonomy = loadTaxonomy();
const PROBLEM = "cf:2154B";
const NOW = "2026-12-16T12:00:00.000Z";

// Unrelated nodes of the three dimensions: no ancestor pairs, so the limit of
// three primaries is the only rule a random set can break.
const POOL = [
  "binary-search",
  "two-pointers",
  "prefix-sums",
  "greedy",
  "dp-classic",
  "bitset-speedup",
  "idea-parity",
  "idea-invariant",
  "idea-small-cases",
  "idea-monotonicity",
  "pit-overflow",
  "pit-off-by-one",
  "pit-edge-cases",
  "pit-precision",
];

const ROLE = fc.constantFrom("none", "primary", "secondary");

/** A random assignment of a role to every node of the pool. */
const labelSet = fc
  .array(ROLE, { minLength: POOL.length, maxLength: POOL.length })
  .map((roles) => ({
    primary: POOL.filter((_, i) => roles[i] === "primary"),
    secondary: POOL.filter((_, i) => roles[i] === "secondary"),
  }));

/** A set the rules accept. */
const validSet = labelSet.filter((labels) => validateManualLabels(taxonomy, labels).length === 0);

let db: Kysely<Database>;

beforeAll(async () => {
  db = await memoryDb();
  await seedProblem(db, PROBLEM);
  const run = await seedAgentRun(db);
  await db
    .insertInto("problem_label")
    .values([
      {
        problem_id: PROBLEM,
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
        problem_id: PROBLEM,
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
});

afterAll(cleanup);

const rowsOf = (source: "manual" | "agent" | "judge-tag") =>
  db.selectFrom("problem_label").selectAll().where("source", "=", source).orderBy("id").execute();

describe("replaceManualLabels properties", () => {
  it("replaceManualLabels applied twice equals applied once", async () => {
    await fc.assert(
      fc.asyncProperty(validSet, async (labels) => {
        // Act
        await replaceManualLabels(db, PROBLEM, labels, { taxonomy, now: NOW });
        const once = await rowsOf("manual");
        const second = await replaceManualLabels(db, PROBLEM, labels, {
          taxonomy,
          now: "2027-01-01T00:00:00.000Z",
        });

        // Assert
        expect(second).toEqual({ added: 0, removed: 0 });
        expect(await rowsOf("manual")).toEqual(once);
      }),
    );
  });

  it("replaceManualLabels never changes the labels of other sources", async () => {
    const agent = await rowsOf("agent");
    const judge = await rowsOf("judge-tag");
    await fc.assert(
      fc.asyncProperty(validSet, async (labels) => {
        // Act
        await replaceManualLabels(db, PROBLEM, labels, { taxonomy, now: NOW });

        // Assert
        expect(await rowsOf("agent")).toEqual(agent);
        expect(await rowsOf("judge-tag")).toEqual(judge);
      }),
    );
  });

  it("replaceManualLabels leaves exactly the declared set, as read back by labelsBySource", async () => {
    await fc.assert(
      fc.asyncProperty(validSet, async (labels) => {
        // Act
        await replaceManualLabels(db, PROBLEM, labels, { taxonomy, now: NOW });
        const { manual } = await labelsBySource(db, PROBLEM);

        // Assert
        expect(
          manual
            .filter((l) => l.role === "primary")
            .map((l) => l.node)
            .sort(),
        ).toEqual([...labels.primary].sort());
        expect(
          manual
            .filter((l) => l.role === "secondary")
            .map((l) => l.node)
            .sort(),
        ).toEqual([...labels.secondary].sort());
        expect(manual.every((l) => l.confidence === 1)).toBe(true);
      }),
    );
  });

  it("validateManualLabels refuses every set with a dimension over three primaries", () => {
    fc.assert(
      fc.property(labelSet, (labels) => {
        // Arrange
        const perDimension = (prefix: (id: string) => boolean) =>
          labels.primary.filter(prefix).length;
        const over =
          perDimension((id) => taxonomy.nodes.get(id)?.dimension === "subject") > 3 ||
          perDimension((id) => taxonomy.nodes.get(id)?.dimension === "idea") > 3 ||
          perDimension((id) => taxonomy.nodes.get(id)?.dimension === "pitfall") > 3;

        // Act
        const reasons = validateManualLabels(taxonomy, labels);

        // Assert
        expect(reasons.length > 0).toBe(over);
      }),
    );
  });
});
