import { describe, expect, it } from "vitest";
import { renderSyncReport, renderSyncSummary } from "./report.ts";
import type { SourceReport, SyncReport } from "./sync.ts";

function source(fields: Partial<SourceReport> & Pick<SourceReport, "source">): SourceReport {
  return {
    status: "ok",
    error: null,
    warnings: [],
    problemsUpdated: 0,
    problemsCreated: 0,
    attemptsAdded: 0,
    participationsAdded: 0,
    labelsWritten: 0,
    unmappedTags: [],
    ...fields,
  };
}

const REPORT: SyncReport = {
  sources: [
    source({
      source: "codeforces",
      problemsUpdated: 30,
      problemsCreated: 12,
      attemptsAdded: 11,
      participationsAdded: 7,
      labelsWritten: 80,
      warnings: ["gym 1 is not in the gym list: named by its id"],
      unmappedTags: ["communication"],
    }),
    source({ source: "atcoder", status: "failed", error: "fixture failure: atcoder" }),
    source({ source: "cses", problemsUpdated: 30, labelsWritten: 30 }),
  ],
  resolutions: [
    { problemId: "local:cf-round-1-a", method: "cf-round", target: "cf:1A", reason: null },
    {
      problemId: "local:cf-good-string",
      method: "problem-name",
      target: null,
      reason: '3 problems named "good string"',
    },
  ],
  pending: [
    { site: "cf", method: "contest-name", count: 59 },
    { site: "cf", method: "problem-name", count: 1 },
    { site: null, method: "manual", count: 14 },
  ],
  labels: [
    { site: "atcoder", problems: 300, labelled: 0 },
    { site: "cf", problems: 400, labelled: 380 },
    { site: "local", problems: 74, labelled: 0 },
  ],
};

describe("judge sync report", () => {
  it("sync summary lists labels per site and what needs the classifier", () => {
    // Act
    const text = renderSyncSummary(REPORT);

    // Assert
    expect(text).toContain("labels by site (problems with a label / problems):");
    expect(text).toContain("  atcoder: 0 / 300, 300 need the classifier");
    expect(text).toContain("  cf: 380 / 400, 20 need the classifier");
    expect(text).toContain("  local: 0 / 74, 74 need the classifier");
    expect(text).toContain("need the classifier: 394 problems");
  });

  it("sync summary lists each source with its counts", () => {
    // Act
    const text = renderSyncSummary(REPORT);

    // Assert
    expect(text).toContain(
      "codeforces: ok, 30 problems updated, 12 created, 11 attempts, 7 participations, 80 labels",
    );
    expect(text).toContain(
      "cses: ok, 30 problems updated, 0 created, 0 attempts, 0 participations, 30 labels",
    );
    expect(text).toContain("unmapped tags: codeforces: communication");
    expect(text).toContain("warning: codeforces: gym 1 is not in the gym list: named by its id");
    expect(text).toContain("provisional problems: 1 resolved, 1 unresolved, 74 still pending");
    expect(text).toContain("  cf contest-name: 59");
    expect(text).toContain("  (no site) manual: 14");
  });

  it("sync summary lists failed sources", () => {
    // Act
    const text = renderSyncSummary(REPORT);

    // Assert
    expect(text).toContain("atcoder: FAILED: fixture failure: atcoder");
  });

  it("sync report lists unresolved provisionals with reasons", () => {
    // Act
    const summary = renderSyncSummary(REPORT);
    const full = renderSyncReport(REPORT);

    // Assert
    expect(full.startsWith(summary)).toBe(true);
    expect(full).toContain("unresolved provisional problems");
    expect(full).toContain('  local:cf-good-string (problem-name): 3 problems named "good string"');
    expect(full).not.toContain("local:cf-round-1-a (");
    expect(summary).not.toContain("local:cf-good-string");
  });

  it("sync report lists peer benchmark status and unavailability reasons", () => {
    // Arrange
    const withBenchmarks: SyncReport = {
      ...REPORT,
      benchmarks: [
        { contestId: "cf:2183", site: "cf", status: "ok", rowsWritten: 2, reason: null },
        {
          contestId: "cf:2162",
          site: "cf",
          status: "skipped",
          rowsWritten: 0,
          reason: "insufficient samples in peer/higher rating bands",
        },
        {
          contestId: "atcoder:abc363",
          site: "atcoder",
          status: "unavailable",
          rowsWritten: 0,
          reason: "atcoder has no public unauthenticated standings API with ratings",
        },
      ],
    };

    // Act
    const summary = renderSyncSummary(withBenchmarks);
    const full = renderSyncReport(withBenchmarks);

    // Assert
    expect(summary).toContain("peer benchmarks: 1 ok (2 bands), 2 skipped/unavailable");
    expect(full.startsWith(summary)).toBe(true);
    expect(full).toContain("peer benchmarks");
    expect(full).toContain("  cf:2183: ok (2 bands)");
    expect(full).toContain("  cf:2162: skipped (insufficient samples in peer/higher rating bands)");
    expect(full).toContain(
      "  atcoder:abc363: unavailable (atcoder has no public unauthenticated standings API with ratings)",
    );
  });
});
