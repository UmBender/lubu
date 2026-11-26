import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../../taxonomy/load.ts";
import type { TaxonomyNode } from "../../taxonomy/types.ts";
import type { Labelling } from "./schema.ts";
import { validateLabelling } from "./validate.ts";

const TAXONOMY = loadTaxonomy();
const active = (dimension: "subject" | "idea") =>
  [...TAXONOMY.nodes.values()].filter((n) => n.dimension === dimension && !n.deprecated);
const SUBJECTS = active("subject");
const IDEAS = active("idea");

function isAncestor(a: TaxonomyNode, b: TaxonomyNode): boolean {
  for (let p = b.parent; p !== null; p = TAXONOMY.nodes.get(p)?.parent ?? null) {
    if (p === a.id) return true;
  }
  return false;
}

/** Distinct nodes, at most `max` primaries with no ancestor pair, the rest secondary. */
function dimension(pool: TaxonomyNode[], needPrimary: boolean) {
  return fc
    .uniqueArray(fc.constantFrom(...pool), { maxLength: 6, selector: (n) => n.id })
    .chain((nodes) =>
      fc
        .array(fc.double({ min: 0.01, max: 1, noNaN: true }), {
          minLength: nodes.length,
          maxLength: nodes.length,
        })
        .map((confidences) => {
          const primary: TaxonomyNode[] = [];
          const secondary: TaxonomyNode[] = [];
          for (const n of nodes) {
            const clash = primary.some((p) => isAncestor(p, n) || isAncestor(n, p));
            if (primary.length < 3 && !clash) primary.push(n);
            else secondary.push(n);
          }
          const conf = (n: TaxonomyNode) => confidences[nodes.indexOf(n)] ?? 1;
          return {
            primary: primary.map((n) => ({ node: n.id, confidence: conf(n) })),
            secondary: secondary.map((n) => ({ node: n.id, confidence: conf(n) })),
          };
        }),
    )
    .filter((d) => !needPrimary || d.primary.length > 0);
}

const LABELLING: fc.Arbitrary<Labelling> = fc.record({
  subject: dimension(SUBJECTS, true),
  idea: dimension(IDEAS, false),
});

describe("classify labelling validation properties", () => {
  it("a labelling built by the rules always passes", () => {
    fc.assert(
      fc.property(LABELLING, (labelling) => {
        expect(validateLabelling(labelling, TAXONOMY)).toEqual([]);
      }),
    );
  });

  it("breaking one rule always fails", () => {
    const breakers: ((l: Labelling) => Labelling)[] = [
      (l) => ({ ...l, subject: { ...l.subject, primary: [] } }),
      (l) => ({
        ...l,
        subject: {
          ...l.subject,
          secondary: [...l.subject.secondary, { node: "no-such", confidence: 0.5 }],
        },
      }),
      (l) => ({
        ...l,
        idea: {
          ...l.idea,
          secondary: [...l.idea.secondary, { node: "pit-overflow", confidence: 0.5 }],
        },
      }),
      (l) => ({
        ...l,
        subject: {
          ...l.subject,
          primary: l.subject.primary.map((p, i) => (i === 0 ? { ...p, confidence: 0 } : p)),
        },
      }),
      (l) => ({
        ...l,
        subject: {
          ...l.subject,
          secondary: [...l.subject.secondary, ...l.subject.primary.slice(0, 1)],
        },
      }),
    ];
    fc.assert(
      fc.property(LABELLING, fc.constantFrom(...breakers), (labelling, breakIt) => {
        expect(validateLabelling(breakIt(labelling), TAXONOMY)).not.toEqual([]);
      }),
    );
  });
});
