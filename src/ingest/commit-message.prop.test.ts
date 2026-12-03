import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseCommitSubject } from "./commit-grammar.ts";
import { buildCommitMessage, parseCommitMessage, type CommitPlan } from "./commit-message.ts";

const word = fc.stringMatching(/^[a-z0-9]{1,8}$/).filter((w) => w !== "from");
const words = fc.array(word, { minLength: 1, maxLength: 4 }).map((w) => w.join(" "));

const planArb: fc.Arbitrary<CommitPlan> = fc
  .record({
    kind: fc.constantFrom("contest" as const, "question" as const, "list" as const),
    virtual: fc.boolean(),
    site: fc.constantFrom("codeforces", "atcoder", "cses", "gempro", "codechef", "obi"),
    name: words,
    list: words,
    contest: fc.option(fc.constant("cf:2276"), { nil: null }),
    problems: fc.array(
      fc.record({
        id: fc.constantFrom("cf:1A", "local:cses-x", "atcoder:abc485_a"),
        path: words.map((w) => `contest/1/${w}.cpp`),
      }),
      { minLength: 1, maxLength: 5 },
    ),
    link: fc.option(fc.constant("https://example.org/x"), { nil: null }),
    solvedAt: fc.constantFrom("2026-01-01", "2026-12-31"),
  })
  .map((p) => ({
    ...p,
    virtual: p.kind === "contest" && p.virtual,
    list: p.kind === "list" ? p.list : null,
  }));

describe("commit message properties", () => {
  it("build then parse returns the same plan", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const message = buildCommitMessage(plan);
        expect(parseCommitMessage(message)).toEqual(plan);
        expect(parseCommitSubject(message.split("\n")[0] ?? "")?.rule).toBe("G1");
      }),
    );
  });
});
