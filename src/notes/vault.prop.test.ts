import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { lubuIds } from "./frontmatter.ts";
import { indexNotes, type VaultFile } from "./vault.ts";

const TAXONOMY = loadTaxonomy();
const IDS = ["graphs", "shortest-paths", "dijkstra", "idea-parity", "pit-overflow", "nope"];
const NAMES = ["a.md", "B.md", "Notas/c.md", "Notas/Técnicas/d.md", "e.md", "Z/f.md", "g.md"];

const textArb: fc.Arbitrary<string> = fc.oneof(
  fc
    .array(fc.constantFrom(...IDS), { maxLength: 4 })
    .map((ids) => `---\nlubu: [${ids.join(", ")}]\n---\nbody\n`),
  fc.constantFrom(...IDS).map((id) => `---\nlubu: ${id}\n---\n`),
  fc.constant("# no frontmatter\n"),
  fc.constant("---\nlubu: 7\n---\n"),
  fc.constant("---\n- not a mapping\n---\n"),
);

/** Files with distinct paths. */
const filesArb: fc.Arbitrary<VaultFile[]> = fc.uniqueArray(
  fc.record({ path: fc.constantFrom(...NAMES), text: textArb }),
  { selector: (file) => file.path, maxLength: NAMES.length },
);

const RESERVED = new Set(["true", "false", "null"]);
const idArb = fc.stringMatching(/^[a-z][a-z0-9-]{0,20}$/).filter((id) => !RESERVED.has(id));

describe("notes vault properties", () => {
  it("index notes given any file order returns the same index", () => {
    fc.assert(
      fc.property(
        filesArb.chain((files) =>
          fc.tuple(
            fc.constant(files),
            fc.shuffledSubarray(files, { minLength: files.length, maxLength: files.length }),
          ),
        ),
        ([files, shuffled]) => {
          const a = indexNotes(files, TAXONOMY);
          const b = indexNotes(shuffled, TAXONOMY);
          expect([...b.byNode.entries()]).toEqual([...a.byNode.entries()]);
          expect(b.warnings).toEqual(a.warnings);
          expect(b.linked).toBe(a.linked);
        },
      ),
    );
  });

  it("index notes given the same files twice returns the same index", () => {
    fc.assert(
      fc.property(filesArb, (files) => {
        const a = indexNotes(files, TAXONOMY);
        const b = indexNotes(files, TAXONOMY);
        expect([...b.byNode.entries()]).toEqual([...a.byNode.entries()]);
        expect(b).toEqual(a);
      }),
    );
  });

  it("lubu ids given any id list written as frontmatter reads it back", () => {
    fc.assert(
      fc.property(fc.uniqueArray(idArb, { minLength: 1, maxLength: 6 }), (ids) => {
        const text = `---\ntitle: nota\nlubu:\n${ids.map((id) => `  - ${id}\n`).join("")}---\n`;
        expect(lubuIds(text)).toEqual({ kind: "ids", ids });
      }),
    );
  });
});
