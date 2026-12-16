import type { Kysely } from "kysely";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { Database, LABEL_ROLES, LABEL_SOURCES } from "./schema.ts";

// The labels a person declares for a problem: `source = 'manual'`, which wins
// over `agent` and `judge-tag` (ADR-T03-3, ADR-T19d-1).

type LabelSource = (typeof LABEL_SOURCES)[number];
type LabelRole = (typeof LABEL_ROLES)[number];

/** At most this many primaries per dimension (ADR-T03-3). */
const MAX_PRIMARIES = 3;

/** A refusal: the message says why, and nothing was changed. */
export class ManualLabelError extends Error {}

/** The nodes a person declares: the primaries and the secondaries. */
export interface ManualLabelSet {
  primary: readonly string[];
  secondary: readonly string[];
}

export interface ManualLabelOptions {
  taxonomy: Taxonomy;
  /** ISO 8601, the `created_at` of the rows it inserts. */
  now: string;
}

/** What `replaceManualLabels` did to the manual rows of a problem. */
export interface ManualLabelChange {
  added: number;
  removed: number;
}

/** One label of a problem. */
export interface LabelLine {
  role: LabelRole;
  node: string;
  confidence: number;
}

export type LabelsBySource = Record<LabelSource, LabelLine[]>;

function isAncestor(taxonomy: Taxonomy, ancestor: string, node: string): boolean {
  for (let p = taxonomy.nodes.get(node)?.parent ?? null; p !== null; ) {
    if (p === ancestor) return true;
    p = taxonomy.nodes.get(p)?.parent ?? null;
  }
  return false;
}

/** The reasons a set breaks the rules of ADR-T03-3, one per line; empty when valid. */
export function validateManualLabels(taxonomy: Taxonomy, labels: ManualLabelSet): string[] {
  const reasons: string[] = [];
  const seen = new Set<string>();
  for (const node of [...labels.primary, ...labels.secondary]) {
    if (seen.has(node)) {
      reasons.push(`${node} appears twice`);
      continue;
    }
    seen.add(node);
    const found = taxonomy.nodes.get(node);
    if (found === undefined) reasons.push(`unknown node ${node}`);
    else if (found.deprecated) {
      reasons.push(
        found.replacedBy === null
          ? `${node} is deprecated`
          : `${node} is deprecated (use ${found.replacedBy})`,
      );
    }
  }
  const perDimension = new Map<string, number>();
  for (const node of labels.primary) {
    const dimension = taxonomy.nodes.get(node)?.dimension;
    if (dimension !== undefined) perDimension.set(dimension, (perDimension.get(dimension) ?? 0) + 1);
  }
  for (const [dimension, count] of perDimension) {
    if (count > MAX_PRIMARIES) {
      reasons.push(`${dimension}: ${count} primaries (at most ${MAX_PRIMARIES})`);
    }
  }
  for (const a of labels.primary) {
    for (const b of labels.primary) {
      if (isAncestor(taxonomy, a, b)) reasons.push(`${a} is an ancestor of ${b}`);
    }
  }
  return reasons;
}

/** Fails with `ManualLabelError` unless the problem row exists. */
export async function requireProblem(db: Kysely<Database>, problemId: string): Promise<void> {
  const row = await db
    .selectFrom("problem")
    .select("id")
    .where("id", "=", problemId)
    .executeTakeFirst();
  if (row === undefined) throw new ManualLabelError(`unknown problem ${problemId}`);
}

/** The labels of a problem by source, primaries first, then by node id. */
export async function labelsBySource(
  db: Kysely<Database>,
  problemId: string,
): Promise<LabelsBySource> {
  const rows = await db
    .selectFrom("problem_label")
    .select(["source", "role", "node_id", "confidence"])
    .where("problem_id", "=", problemId)
    .orderBy("role")
    .orderBy("node_id")
    .execute();
  const labels: LabelsBySource = { manual: [], agent: [], "judge-tag": [] };
  // 'primary' sorts before 'secondary', so the query order is the output order.
  for (const row of rows) {
    labels[row.source as LabelSource].push({
      role: row.role as LabelRole,
      node: row.node_id,
      confidence: row.confidence,
    });
  }
  return labels;
}

/**
 * Makes the manual labels of the problem exactly this set, in one transaction,
 * writing only the difference. The rows of other sources are never touched.
 */
export async function replaceManualLabels(
  db: Kysely<Database>,
  problemId: string,
  labels: ManualLabelSet,
  options: ManualLabelOptions,
): Promise<ManualLabelChange> {
  const reasons = validateManualLabels(options.taxonomy, labels);
  if (reasons.length > 0) throw new ManualLabelError(reasons.join("\n"));
  const wanted = new Map<string, LabelRole>([
    ...labels.primary.map((node) => [node, "primary"] as const),
    ...labels.secondary.map((node) => [node, "secondary"] as const),
  ]);
  return db.transaction().execute(async (trx) => {
    const current = await trx
      .selectFrom("problem_label")
      .select(["id", "node_id", "role"])
      .where("problem_id", "=", problemId)
      .where("source", "=", "manual")
      .execute();
    const stale = current.filter((row) => wanted.get(row.node_id) !== row.role);
    if (stale.length > 0) {
      await trx
        .deleteFrom("problem_label")
        .where(
          "id",
          "in",
          stale.map((row) => row.id),
        )
        .execute();
    }
    const kept = new Set(
      current.filter((row) => !stale.includes(row)).map((row) => row.node_id),
    );
    const missing = [...wanted].filter(([node]) => !kept.has(node));
    if (missing.length > 0) {
      await trx
        .insertInto("problem_label")
        .values(
          missing.map(([node, role]) => ({
            problem_id: problemId,
            node_id: node,
            role,
            confidence: 1,
            source: "manual",
            source_detail: null,
            agent_run_id: null,
            taxonomy_version: options.taxonomy.version,
            created_at: options.now,
          })),
        )
        .execute();
    }
    return { added: missing.length, removed: stale.length };
  });
}

/** Deletes the manual labels of the problem and returns how many there were. */
export async function clearManualLabels(db: Kysely<Database>, problemId: string): Promise<number> {
  const result = await db
    .deleteFrom("problem_label")
    .where("problem_id", "=", problemId)
    .where("source", "=", "manual")
    .executeTakeFirst();
  return Number(result.numDeletedRows);
}
