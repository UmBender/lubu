import { describe, expect, it } from "vitest";
import { fixedClock, isoNow, localDate, manualClock, systemClock } from "./clock.ts";

describe("clock", () => {
  it("local date is the calendar day of an instant where I am", () => {
    // Arrange: noon in the local time zone
    const noon = new Date(2026, 0, 5, 12).getTime();

    // Act and Assert
    expect(localDate(noon)).toBe("2026-01-05");
  });

  it("fixed clock always returns the same instant", () => {
    // Arrange
    const clock = fixedClock(1_700_000_000_000);

    // Act
    const times = [clock.now(), clock.now()];

    // Assert
    expect(times).toEqual([1_700_000_000_000, 1_700_000_000_000]);
  });

  it("manual clock moves only by the advanced amount", () => {
    // Arrange
    const clock = manualClock(1_000);

    // Act
    clock.advance(250);
    clock.advance(0);

    // Assert
    expect(clock.now()).toBe(1_250);
  });

  it("manual clock given a negative or non-finite step throws", () => {
    // Arrange
    const clock = manualClock(0);

    // Act and Assert
    expect(() => clock.advance(-1)).toThrow(RangeError);
    expect(() => clock.advance(Number.NaN)).toThrow(RangeError);
    expect(clock.now()).toBe(0);
  });

  it("iso now formats the clock time in UTC", () => {
    // Arrange
    const clock = fixedClock(Date.UTC(2026, 10, 26, 12, 30, 0));

    // Act
    const iso = isoNow(clock);

    // Assert
    expect(iso).toBe("2026-11-26T12:30:00.000Z");
  });

  it("system clock returns a plausible current epoch", () => {
    // Act
    const now = systemClock.now();

    // Assert: after 2026-01-01, as an integer number of milliseconds.
    expect(Number.isInteger(now)).toBe(true);
    expect(now).toBeGreaterThan(Date.UTC(2026, 0, 1));
  });
});
