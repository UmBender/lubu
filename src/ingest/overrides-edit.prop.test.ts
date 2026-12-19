import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseOverrides } from "./config.ts";
import { appendOverrides, planOverrideEntries } from "./overrides-edit.ts";

const path = fc
  .array(fc.stringMatching(/^[a-z][a-z0-9_]{0,7}$/), { minLength: 1, maxLength: 4 })
  .map((segments) => segments.join("/"));
const reason = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ,.:_#-]{0,29}$/);
const problem = fc.stringMatching(/^[a-z][a-z0-9]{0,5}:[A-Za-z0-9]{1,8}$/);

const entries = fc.uniqueArray(fc.record({ path, problem, reason }), {
  selector: (e) => e.path,
  maxLength: 8,
});

/** A file with these entries written by hand, comments and all. */
function fileOf(old: readonly { path: string; problem: string; reason: string }[]): string {
  const lines = ["# kept", "version: 1", "", "overrides:"];
  for (const e of old) {
    lines.push(`  # about ${e.path}`, `  - path: ${JSON.stringify(e.path)}`);
    lines.push(
      `    problem: ${JSON.stringify(e.problem)}`,
      `    reason: ${JSON.stringify(e.reason)}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

const asOverride = (e: { path: string; problem: string; reason: string }) => ({
  path: e.path,
  ignore: false,
  problem: e.problem,
  contest: null,
  name: null,
  url: null,
  reason: e.reason,
});

describe("appendOverrides properties", () => {
  it("appendOverrides then parseOverrides returns the old entries intact plus the new ones", () => {
    fc.assert(
      fc.property(entries, entries, (old, wanted) => {
        // Arrange
        const text = fileOf(old);
        const fresh = wanted.filter((w) => !old.some((o) => o.path === w.path));

        // Act
        const result = appendOverrides(text, fresh);

        // Assert
        expect(parseOverrides(result)).toEqual([...old, ...fresh].map(asOverride));
        expect(result.startsWith("# kept\n")).toBe(true);
        for (const e of old) expect(result).toContain(`  # about ${e.path}\n`);
      }),
    );
  });

  it("appending the same entries twice adds them once", () => {
    fc.assert(
      fc.property(entries, entries, (old, wanted) => {
        // Arrange
        const first = planOverrideEntries(
          parseOverrides(fileOf(old)),
          wanted.filter((w) => !old.some((o) => o.path === w.path)),
        );
        const once = appendOverrides(fileOf(old), first.add);

        // Act
        const second = planOverrideEntries(parseOverrides(once), first.add);
        const twice = appendOverrides(once, second.add);

        // Assert
        expect(second.add).toEqual([]);
        expect(twice).toBe(once);
      }),
    );
  });
});
