import { describe, expect, it } from "vitest";
import { seededRng, systemSeed } from "./rng.ts";

describe("rng", () => {
  it("seeded rng with seed 42 yields a pinned sequence", () => {
    // Arrange
    const rng = seededRng(42);

    // Act
    const values = [rng.next(), rng.next(), rng.next()].map((v) => v.toFixed(8));

    // Assert: pinned so a change to the generator is noticed.
    expect(values).toEqual(["0.60110375", "0.44829056", "0.85246579"]);
  });

  it("seeded rng keeps the seed it started from", () => {
    expect(seededRng(7).seed).toBe(7);
  });

  it("seeded rng given a non-integer seed throws", () => {
    expect(() => seededRng(1.5)).toThrow(RangeError);
  });

  it("int given an empty or non-integer range throws", () => {
    // Arrange
    const rng = seededRng(1);

    // Act and Assert
    expect(() => rng.int(3, 2)).toThrow(RangeError);
    expect(() => rng.int(0.5, 2)).toThrow(RangeError);
    expect(() => rng.int(0, 2.5)).toThrow(RangeError);
  });

  it("system seed is an unsigned 32-bit integer", () => {
    // Act
    const seed = systemSeed();

    // Assert
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThan(2 ** 32);
  });
});
