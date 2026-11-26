import type { Taxonomy } from "../../taxonomy/types.ts";
import type { Labelling } from "./schema.ts";

/** At most this many primaries per dimension (ADR-T03-3). */
export const MAX_PRIMARIES = 3;

const ARTICLE: Record<string, string> = {
  subject: "a subject",
  idea: "an idea",
  pitfall: "a pitfall",
};

function isAncestor(taxonomy: Taxonomy, ancestor: string, node: string): boolean {
  for (let p = taxonomy.nodes.get(node)?.parent ?? null; p !== null;) {
    if (p === ancestor) return true;
    p = taxonomy.nodes.get(p)?.parent ?? null;
  }
  return false;
}

/** The reasons a labelling breaks the rules of the taxonomy; empty when valid. */
export function validateLabelling(labelling: Labelling, taxonomy: Taxonomy): string[] {
  const reasons: string[] = [];
  for (const dimension of ["subject", "idea"] as const) {
    const { primary, secondary } = labelling[dimension];
    const say = (text: string) => reasons.push(`${dimension}: ${text}`);
    if (primary.length > MAX_PRIMARIES)
      say(`${primary.length} primaries (at most ${MAX_PRIMARIES})`);
    if (dimension === "subject" && primary.length === 0) say("no primary");
    const seen = new Set<string>();
    for (const { node, confidence } of [...primary, ...secondary]) {
      if (seen.has(node)) {
        say(`${node} appears twice`);
        continue;
      }
      seen.add(node);
      const found = taxonomy.nodes.get(node);
      if (found === undefined) {
        say(`unknown node ${node}`);
        continue;
      }
      if (found.dimension !== dimension)
        say(`${node} is ${ARTICLE[found.dimension] ?? "another"} node`);
      if (found.deprecated) {
        say(
          found.replacedBy === null
            ? `${node} is deprecated`
            : `${node} is deprecated (use ${found.replacedBy})`,
        );
      }
      if (!(confidence > 0 && confidence <= 1)) {
        say(`${node} has confidence ${confidence} (must be in (0, 1])`);
      }
    }
    for (const a of primary) {
      for (const b of primary) {
        if (a !== b && isAncestor(taxonomy, a.node, b.node))
          say(`${a.node} is an ancestor of ${b.node}`);
      }
    }
  }
  return reasons;
}
