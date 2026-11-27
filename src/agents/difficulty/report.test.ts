import { describe, expect, it } from "vitest";
import { renderEstimateReport, renderEstimateSummary, renderPilotReport } from "./report.ts";

describe("estimate report", () => {
  it("renders summary, detailed report and pilot report", () => {
    // Arrange
    const report = {
      outcomes: [
        {
          problemId: "local:a",
          site: "local",
          status: "estimated" as const,
          rating: 1600,
          confidence: 0.8,
          comparable: ["cf:1A"],
          reason: "uses dp",
        },
        { problemId: "cf:2B", site: "cf", status: "cached" as const },
        {
          problemId: "gempro:g",
          site: "gempro",
          status: "skipped" as const,
          reason: "no statement",
        },
      ],
      calls: [{ model: "m", problems: 1, status: "ok" as const, inputTokens: 2500 }],
      stoppedByQuota: true,
      dryRun: true,
    };

    // Act
    const summary = renderEstimateSummary(report);
    const full = renderEstimateReport(report);
    const pilot = renderPilotReport(
      {
        requested: 1,
        metrics: {
          n: 1,
          mae: 100,
          bias: 100,
          correlation: null,
          worst: [
            {
              problemId: "cf:10A",
              site: "cf",
              actual: 1400,
              predicted: 1500,
              confidence: 0.8,
              reason: "close",
            },
          ],
        },
        calls: [{ model: "m", problems: 1, status: "ok", inputTokens: 1200 }],
        failed: 0,
        stoppedByQuota: false,
      },
      true,
    );

    // Assert
    expect(summary).toContain("dry run: nothing was written");
    expect(summary).toContain("local: 1 estimated");
    expect(summary).toContain("stopped by the usage limit");
    expect(full).toContain("local:a 1600 (0.80): uses dp");
    expect(pilot).toContain("MAE 100");
    expect(pilot).toContain("cf:10A");

    const withFailure = renderEstimateReport({
      outcomes: [
        { problemId: "dmoj:x", site: "dmoj", status: "failed", reason: "timeout" },
        { problemId: "cf:1A", site: "cf", status: "pending" },
      ],
      calls: [{ model: "m", problems: 1, status: "failed", inputTokens: null }],
      stoppedByQuota: false,
      dryRun: false,
    });
    const pilotShort = renderPilotReport(
      {
        requested: 2,
        metrics: {
          n: 1,
          mae: 50,
          bias: -50,
          correlation: 0.5,
          worst: [
            {
              problemId: "cf:10A",
              site: "cf",
              actual: 1400,
              predicted: 1350,
              confidence: 0.7,
              reason: "ok",
            },
          ],
        },
        calls: [{ model: "m", problems: 2, status: "ok", inputTokens: null }],
        failed: 1,
        stoppedByQuota: true,
      },
      false,
    );
    expect(withFailure).toContain("dmoj:x failed: timeout");
    expect(withFailure).toContain("cf:1A pending");
    expect(pilotShort).toContain("failed: 1");
    expect(pilotShort).toContain("stopped by the usage limit");
  });
});
