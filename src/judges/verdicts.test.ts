import { describe, expect, it } from "vitest";
import { atcoderVerdict, cfVerdict, gemproVerdict } from "./verdicts.ts";

describe("judge verdicts", () => {
  it("cf verdict maps the known verdicts", () => {
    // Act and Assert
    expect(cfVerdict("OK")).toEqual({ verdict: "AC", message: null });
    expect(cfVerdict("WRONG_ANSWER")).toEqual({ verdict: "WA", message: null });
    expect(cfVerdict("CHALLENGED")).toEqual({ verdict: "WA", message: "CHALLENGED" });
    expect(cfVerdict("TIME_LIMIT_EXCEEDED")).toEqual({ verdict: "TLE", message: null });
    expect(cfVerdict("MEMORY_LIMIT_EXCEEDED")).toEqual({ verdict: "MLE", message: null });
    expect(cfVerdict("RUNTIME_ERROR")).toEqual({ verdict: "RE", message: null });
    expect(cfVerdict("COMPILATION_ERROR")).toEqual({ verdict: "CE", message: null });
    expect(cfVerdict("PRESENTATION_ERROR")).toEqual({ verdict: "PE", message: null });
    expect(cfVerdict("IDLENESS_LIMIT_EXCEEDED")).toEqual({
      verdict: "UNKNOWN",
      message: "IDLENESS_LIMIT_EXCEEDED",
    });
    expect(cfVerdict("SKIPPED")).toEqual({ verdict: "UNKNOWN", message: "SKIPPED" });
  });

  it("atcoder verdict maps the known results", () => {
    // Act and Assert
    for (const v of ["AC", "WA", "TLE", "MLE", "RE", "CE"] as const) {
      expect(atcoderVerdict(v)).toEqual({ verdict: v, message: null });
    }
    expect(atcoderVerdict("OLE")).toEqual({ verdict: "UNKNOWN", message: "OLE" });
    expect(atcoderVerdict("IE")).toEqual({ verdict: "UNKNOWN", message: "IE" });
  });

  it("verdicts still judging map to null", () => {
    // Act and Assert
    expect(cfVerdict(undefined)).toBeNull();
    expect(cfVerdict("TESTING")).toBeNull();
    expect(atcoderVerdict("WJ")).toBeNull();
    expect(atcoderVerdict("WR")).toBeNull();
    expect(atcoderVerdict("Judging")).toBeNull();
    expect(atcoderVerdict("3/10")).toBeNull();
  });

  it("gempro verdict maps the known verdicts", () => {
    // Act and Assert
    expect(gemproVerdict("finished", "accepted")).toEqual({ verdict: "AC", message: null });
    expect(gemproVerdict("finished", "wrong_answer")).toEqual({ verdict: "WA", message: null });
    expect(gemproVerdict("finished", "time_limit_exceeded")).toEqual({
      verdict: "TLE",
      message: null,
    });
    expect(gemproVerdict("finished", "memory_limit_exceeded")).toEqual({
      verdict: "MLE",
      message: null,
    });
    expect(gemproVerdict("finished", "runtime_error")).toEqual({ verdict: "RE", message: null });
    expect(gemproVerdict("finished", "compilation_error")).toEqual({
      verdict: "CE",
      message: null,
    });
    expect(gemproVerdict("finished", "presentation_error")).toEqual({
      verdict: "PE",
      message: null,
    });
    expect(gemproVerdict("finished", "output_limit_exceeded")).toEqual({
      verdict: "UNKNOWN",
      message: "output_limit_exceeded",
    });
  });

  it("gempro verdict of an unfinished submission is null", () => {
    // Act and Assert
    expect(gemproVerdict("queued", null)).toBeNull();
    expect(gemproVerdict("running", "accepted")).toBeNull();
    expect(gemproVerdict("finished", null)).toBeNull();
  });
});
