import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { RawSubject, RawTaxonomy } from "./schema.ts";
import { validateTaxonomy } from "./validate.ts";

/**
 * Builds a well-formed taxonomy from random choices: node i hangs under
 * one of the earlier nodes that is not yet at the deepest level, or starts
 * a new area. Every mapping points to an existing node.
 */
function build(parentChoices: number[], ideaCount: number, mapChoices: number[]): RawTaxonomy {
  const roots: RawSubject[] = [];
  const open: { node: RawSubject; depth: number }[] = [];
  const ids: string[] = [];
  parentChoices.forEach((choice, i) => {
    const node: RawSubject = { id: `n${i}`, name: `N${i}`, description: "Nó gerado." };
    ids.push(node.id);
    const slot = choice % (open.length + 1);
    const parent = open[slot];
    if (parent === undefined) {
      roots.push(node);
      open.push({ node, depth: 1 });
    } else {
      (parent.node.children ??= []).push(node);
      if (parent.depth + 1 < 4) open.push({ node, depth: parent.depth + 1 });
    }
  });
  const ideas = Array.from({ length: ideaCount }, (_, i) => ({
    id: `idea-i${i}`,
    name: `I${i}`,
    description: "Ideia gerada.",
  }));
  ids.push(...ideas.map((x) => x.id));
  const codeforces: Record<string, string[]> = {};
  mapChoices.forEach((c, i) => {
    codeforces[`tag ${i}`] = [ids[c % ids.length] ?? "n0"];
  });
  return {
    version: 1,
    subjects: roots,
    ideas,
    pitfalls: [{ id: "pit-p0", name: "P0", description: "Armadilha." }],
    mappings: { codeforces, cses: {}, atcoder: {} },
  };
}

function withoutSubject(nodes: RawSubject[], id: string): RawSubject[] {
  return nodes
    .filter((n) => n.id !== id)
    .map((n) => (n.children ? { ...n, children: withoutSubject(n.children, id) } : n));
}

const shape = fc.tuple(
  fc.array(fc.nat(), { minLength: 1, maxLength: 60 }),
  fc.nat(10),
  fc.array(fc.nat(), { minLength: 1, maxLength: 20 }),
);

describe("taxonomy validator properties", () => {
  it("any generated well-formed taxonomy is valid", () => {
    fc.assert(
      fc.property(shape, ([parents, ideas, maps]) => {
        expect(validateTaxonomy(build(parents, ideas, maps))).toEqual([]);
      }),
    );
  });

  it("removing a referenced node makes the taxonomy invalid", () => {
    fc.assert(
      fc.property(shape, ([parents, ideas, maps]) => {
        // Arrange: drop the first mapped subject node (and its subtree)
        const raw = build(parents, ideas, maps);
        const target = Object.values(raw.mappings.codeforces)
          .flat()
          .find((id) => id.startsWith("n"));
        fc.pre(target !== undefined);
        const broken = { ...raw, subjects: withoutSubject(raw.subjects, target ?? "") };

        // Act
        const errors = validateTaxonomy(broken);

        // Assert
        expect(errors.some((e) => e.includes(`"${target}", which does not exist`))).toBe(true);
      }),
    );
  });
});
