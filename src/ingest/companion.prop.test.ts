import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { codechefContestUrl } from "../../tests/fixtures/companion.ts";
import { targetForCompanion } from "./companion.ts";

describe("companion properties", () => {
  it("companion target given any codechef contest and problem maps to uppercase L8", () => {
    const contest = fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{2,10}$/);
    const problem = fc.stringMatching(/^[A-Za-z0-9]{2,12}$/);

    fc.assert(
      fc.property(contest, problem, (c, p) => {
        // Act
        const got = targetForCompanion(codechefContestUrl(c, p), "Problem");

        // Assert
        expect(got).toEqual({
          unit: `contest/codechef/${c.toUpperCase()}`,
          problem: p.toUpperCase(),
        });
      }),
    );
  });
});
