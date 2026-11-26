import { describe, expect, it } from "vitest";
import type { ClassifyReport } from "./classify.ts";
import { renderClassifyReport, renderClassifySummary } from "./report.ts";
import type { Labelling } from "./schema.ts";

const L = (confidence: number): Labelling => ({
  subject: { primary: [{ node: "dijkstra", confidence }], secondary: [] },
  idea: { primary: [], secondary: [] },
});

const REPORT: ClassifyReport = {
  dryRun: false,
  stoppedByQuota: true,
  calls: [
    { tier: "simple", model: "m-simple", problems: 10, status: "ok", inputTokens: 20_000 },
    {
      tier: "simple",
      model: "m-simple",
      problems: 1,
      status: "invalid-output",
      inputTokens: 15_000,
    },
    { tier: "strong", model: "m-strong", problems: 2, status: "ok", inputTokens: null },
  ],
  outcomes: [
    {
      problemId: "cf:1A",
      site: "cf",
      status: "classified",
      tier: "simple",
      model: "m-simple",
      escalated: false,
      lowConfidence: false,
      labelling: L(0.9),
    },
    {
      problemId: "cf:1B",
      site: "cf",
      status: "classified",
      tier: "strong",
      model: "m-strong",
      escalated: true,
      lowConfidence: true,
      labelling: L(0.5),
    },
    { problemId: "cf:1C", site: "cf", status: "cached" },
    { problemId: "spoj:x", site: "spoj", status: "skipped", reason: "no AC code and no statement" },
    { problemId: "cses:1", site: "cses", status: "failed", reason: "exit code 3" },
    { problemId: "cses:2", site: "cses", status: "pending" },
  ],
};

describe("classify report", () => {
  it("classify summary counts outcomes per site", () => {
    // Act
    const text = renderClassifySummary(REPORT);

    // Assert
    expect(text).toContain(
      "  cf: 2 classified (1 escalated, 1 low confidence), 1 cached, 0 skipped, 0 failed, 0 pending",
    );
    expect(text).toContain(
      "  cses: 0 classified (0 escalated, 0 low confidence), 0 cached, 0 skipped, 1 failed, 1 pending",
    );
    expect(text).toContain(
      "  spoj: 0 classified (0 escalated, 0 low confidence), 0 cached, 1 skipped, 0 failed, 0 pending",
    );
  });

  it("classify summary lists the agent calls and the usage limit", () => {
    // Act
    const text = renderClassifySummary(REPORT);

    // Assert
    expect(text).toContain("agent calls: 3 (simple 2, strong 1), input tokens 35000");
    expect(text).toContain("stopped by the usage limit: 1 problems left; run again to continue");
  });

  it("classify summary marks a dry run", () => {
    // Act and Assert
    expect(renderClassifySummary({ ...REPORT, dryRun: true })).toContain(
      "dry run: nothing was written",
    );
  });

  it("classify report lists skipped, failed and low confidence problems with the labels", () => {
    // Act
    const full = renderClassifyReport(REPORT);

    // Assert
    expect(full.startsWith(renderClassifySummary(REPORT))).toBe(true);
    expect(full).toContain("  spoj:x skipped: no AC code and no statement");
    expect(full).toContain("  cses:1 failed: exit code 3");
    expect(full).toContain("  cf:1B low confidence (strong, escalated): subject dijkstra 0.50");
    expect(full).toContain("  cf:1A (simple): subject dijkstra 0.90");
  });
});
