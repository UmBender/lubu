// A comp contest named "good bye 2025" matched two Codeforces contests,
// "Good Bye 2025" and "Good Bye 2024: 2025 is NEAR", because every word of
// the comp name appears in both; it should match only the contest whose
// name has exactly those words.
import { describe, expect, it } from "vitest";
import { matchCfRound } from "../../src/judges/names.ts";

const CONTESTS = [
  { id: 2053, name: "Good Bye 2024: 2025 is NEAR" },
  { id: 2178, name: "Good Bye 2025" },
];

describe("regression T04 good-bye-2025", () => {
  it("cf round match given good bye 2025 picks the contest with exactly those words", () => {
    // Act
    const result = matchCfRound({ contestName: "good bye 2025", division: null }, CONTESTS);

    // Assert
    expect(result).toEqual({ contestId: 2178, reason: null });
  });
});
