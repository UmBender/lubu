import { describe, expect, it } from "vitest";
import {
  atcoderToCf,
  clampRating,
  csesRatings,
  fitLogSolves,
  problemDifficulty,
  type LogFit,
} from "./difficulty.ts";

const FIT: LogFit = { a: 4000, b: -250, residualSd: 300, n: 100 };

describe("difficulty", () => {
  it("atcoder conversion follows the table and its slope above 2800", () => {
    // Act and Assert
    expect(atcoderToCf(0)).toBe(800);
    expect(atcoderToCf(400)).toBe(1100);
    expect(atcoderToCf(600)).toBe(1250);
    expect(atcoderToCf(1200)).toBe(1650);
    expect(atcoderToCf(2800)).toBe(2700);
    expect(atcoderToCf(3200)).toBe(3000);
  });

  it("rating clamp keeps ratings inside 800 and 3500", () => {
    // Act and Assert
    expect(clampRating(100)).toBe(800);
    expect(clampRating(1234)).toBe(1234);
    expect(clampRating(5000)).toBe(3500);
  });

  it("log fit given points on a line returns its coefficients and zero residual", () => {
    // Arrange
    const points = [10, 100, 1000, 10000].map((solved) => ({
      solved,
      rating: 3000 - 200 * Math.log(solved),
    }));

    // Act
    const fit = fitLogSolves(points);

    // Assert
    expect(fit?.a).toBeCloseTo(3000, 6);
    expect(fit?.b).toBeCloseTo(-200, 6);
    expect(fit?.residualSd).toBeCloseTo(0, 6);
    expect(fit?.n).toBe(4);
  });

  it("log fit given fewer than two distinct solve counts or no solves returns null", () => {
    // Act and Assert
    expect(fitLogSolves([])).toBeNull();
    expect(
      fitLogSolves([
        { solved: 50, rating: 1000 },
        { solved: 50, rating: 1200 },
        { solved: 0, rating: 2000 },
      ]),
    ).toBeNull();
  });

  it("cses ratings apply the fit, the population offset and half the drop-off", () => {
    // Arrange
    const tasks = [
      { code: "1", category: "Intro", solved: Math.exp(10) },
      { code: "2", category: "Intro", solved: Math.exp(9) },
      { code: "3", category: "Graphs", solved: Math.exp(8) },
      { code: "4", category: "Graphs", solved: Math.exp(6) },
    ];

    // Act
    const ratings = csesRatings(tasks, FIT);

    // Assert: 4000 − 250·ln(s) + 300, plus the shift of the section:
    // 0.5 · (−250) · ln(e^10 / e^8) = −250 for Graphs, 0 for Intro.
    expect(ratings.get("1")).toBe(1800);
    expect(ratings.get("2")).toBe(2050);
    expect(ratings.get("3")).toBe(2300 - 250);
    expect(ratings.get("4")).toBe(2800 - 250);
  });

  it("cses ratings clamp to the scale and skip tasks nobody solved", () => {
    // Arrange
    const tasks = [
      { code: "1", category: "Intro", solved: Math.exp(20) },
      { code: "2", category: "Intro", solved: 0 },
    ];

    // Act
    const ratings = csesRatings(tasks, FIT);

    // Assert
    expect(ratings.get("1")).toBe(800);
    expect(ratings.has("2")).toBe(false);
  });

  it("problem difficulty by site carries the rating, the reliability and the source", () => {
    // Arrange
    const cses = new Map([["1068", 900]]);
    const cf = { site: "cf", code: "1A", difficulty: 1700, difficultyScale: "cf-rating" };
    const ac = {
      site: "atcoder",
      code: "abc1_a",
      difficulty: 400,
      difficultyScale: "atcoder-difficulty",
    };
    const cs = { site: "cses", code: "1068", difficulty: null, difficultyScale: null };

    // Act and Assert
    expect(problemDifficulty(cf, cses)).toEqual({
      rating: 1700,
      reliability: 1,
      source: "cf-rating",
    });
    expect(problemDifficulty(ac, cses)).toEqual({
      rating: 1100,
      reliability: 0.8,
      source: "atcoder",
    });
    expect(problemDifficulty(cs, cses)).toEqual({
      rating: 900,
      reliability: 0.6,
      source: "cses-estimate",
    });
  });

  it("problem difficulty is missing for gempro, local, unrated and unknown cses problems", () => {
    // Arrange
    const cses = new Map<string, number>();
    const none = { difficulty: null, difficultyScale: null };

    // Act and Assert
    expect(problemDifficulty({ site: "gempro", code: "x", ...none }, cses)).toBeNull();
    expect(problemDifficulty({ site: "local", code: "x", ...none }, cses)).toBeNull();
    expect(problemDifficulty({ site: "cf", code: "1Z", ...none }, cses)).toBeNull();
    expect(problemDifficulty({ site: "cses", code: "9999", ...none }, cses)).toBeNull();
  });

  it("problem difficulty clamps a judge rating to the scale", () => {
    // Arrange
    const easy = {
      site: "atcoder",
      code: "a",
      difficulty: 1,
      difficultyScale: "atcoder-difficulty",
    };

    // Act and Assert
    expect(problemDifficulty(easy, new Map())?.rating).toBe(801);
  });

  it("problem difficulty uses agent estimate when judge difficulty is missing and judge wins", () => {
    // Arrange
    const estimates = new Map([
      ["local:p1", 1600],
      ["cf:1A", 2200],
    ]);
    const local = { site: "local", code: "p1", difficulty: null, difficultyScale: null };
    const cf = { site: "cf", code: "1A", difficulty: 1400, difficultyScale: "cf-rating" };

    // Act and Assert
    expect(problemDifficulty(local, new Map(), estimates)).toEqual({
      rating: 1600,
      reliability: 0.5,
      source: "agent-estimate",
    });
    expect(problemDifficulty(cf, new Map(), estimates)).toEqual({
      rating: 1400,
      reliability: 1,
      source: "cf-rating",
    });
  });
});
