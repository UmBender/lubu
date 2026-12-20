import { describe, expect, it } from "vitest";
import { loadTaxonomy } from "../taxonomy/load.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { listCauseOptions, resolveCauseInput } from "./cause-input.ts";

const TAXONOMY = loadTaxonomy();

/** The real taxonomy with `pit-overflow` deprecated. */
function withDeprecated(): Taxonomy {
  const nodes = new Map(TAXONOMY.nodes);
  const node = nodes.get("pit-overflow");
  if (node === undefined) throw new Error("pit-overflow is missing");
  nodes.set(node.id, { ...node, deprecated: true, replacedBy: "pit-precision" });
  return { ...TAXONOMY, nodes };
}

describe("resolveCauseInput", () => {
  it.each(["misread", "wrong-idea", "implementation", "unknown"])(
    "resolveCauseInput given a fixed code returns it (%s)",
    (code) => {
      expect(resolveCauseInput(`  ${code}  `, TAXONOMY)).toEqual({
        ok: true,
        id: code,
        cause: { nodeId: null, code },
      });
    },
  );

  it("resolveCauseInput given a pitfall id or stripped id returns the node", () => {
    expect(resolveCauseInput("pit-overflow", TAXONOMY)).toEqual({
      ok: true,
      id: "pit-overflow",
      cause: { nodeId: "pit-overflow", code: null },
    });
    expect(resolveCauseInput("overflow", TAXONOMY)).toEqual({
      ok: true,
      id: "pit-overflow",
      cause: { nodeId: "pit-overflow", code: null },
    });
  });

  it("resolveCauseInput given a unique prefix returns the matching cause", () => {
    expect(resolveCauseInput("mis", TAXONOMY)).toEqual({
      ok: true,
      id: "misread",
      cause: { nodeId: null, code: "misread" },
    });
    expect(resolveCauseInput("ov", TAXONOMY)).toEqual({
      ok: true,
      id: "pit-overflow",
      cause: { nodeId: "pit-overflow", code: null },
    });
    expect(resolveCauseInput("pit-ov", TAXONOMY)).toEqual({
      ok: true,
      id: "pit-overflow",
      cause: { nodeId: "pit-overflow", code: null },
    });
  });

  it("resolveCauseInput given an ambiguous prefix lists every matching cause", () => {
    const result = resolveCauseInput("o", TAXONOMY);

    expect(result).toEqual({
      ok: false,
      kind: "ambiguous",
      matches: ["pit-overflow", "pit-off-by-one"],
      message: 'ambiguous cause "o": pit-overflow, pit-off-by-one',
    });

    const withPit = resolveCauseInput("pit-o", TAXONOMY);
    expect(withPit).toEqual({
      ok: false,
      kind: "ambiguous",
      matches: ["pit-overflow", "pit-off-by-one"],
      message: 'ambiguous cause "pit-o": pit-overflow, pit-off-by-one',
    });

    const wrong = resolveCauseInput("wrong", TAXONOMY);
    expect(wrong).toEqual({
      ok: false,
      kind: "ambiguous",
      matches: ["wrong-idea", "pit-wrong-complexity"],
      message: 'ambiguous cause "wrong": wrong-idea, pit-wrong-complexity',
    });
  });

  it("resolveCauseInput given a deprecated pitfall names its replacement", () => {
    const taxonomy = withDeprecated();

    expect(resolveCauseInput("pit-overflow", taxonomy)).toEqual({
      ok: false,
      kind: "invalid",
      message: "pit-overflow is deprecated (use pit-precision)",
    });
    expect(resolveCauseInput("overflow", taxonomy)).toEqual({
      ok: false,
      kind: "invalid",
      message: "pit-overflow is deprecated (use pit-precision)",
    });
    // Prefix search ignores deprecated nodes, leaving only pit-off-by-one.
    expect(resolveCauseInput("o", taxonomy)).toEqual({
      ok: true,
      id: "pit-off-by-one",
      cause: { nodeId: "pit-off-by-one", code: null },
    });
  });

  it.each(["", "   ", "Misread", "zzzz", "pit-nope", "dijkstra", "idea-two-pointers"])(
    "resolveCauseInput given unknown or empty input fails (%j)",
    (input) => {
      const result = resolveCauseInput(input, TAXONOMY);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.kind).toBe("invalid");
        expect(result.message).toContain("unknown cause");
      }
    },
  );
});

describe("listCauseOptions", () => {
  it("listCauseOptions lists fixed codes and active pitfalls only", () => {
    const options = listCauseOptions(withDeprecated());

    expect(options.slice(0, 4)).toEqual(["misread", "wrong-idea", "implementation", "unknown"]);
    expect(options).toContain("pit-off-by-one");
    expect(options).not.toContain("pit-overflow");
    expect(options).not.toContain("dijkstra");
  });
});
