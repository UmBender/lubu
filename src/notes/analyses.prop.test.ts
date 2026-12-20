import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import {
  analysisPath,
  renderProblemAnalysis,
  type AnalysisEvaluation,
  type ProblemAnalysisData,
} from "./analyses.ts";
import { writeVaultFile } from "./write.ts";

const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const isoDay = fc
  .integer({ min: 0, max: 3650 })
  .map((days) => new Date(Date.UTC(2020, 0, 1) + days * 86_400_000).toISOString());

const evalArb: fc.Arbitrary<AnalysisEvaluation> = fc
  .record({
    id: fc.integer({ min: 1, max: 1000 }),
    createdAt: isoDay,
    summary: fc.string({ minLength: 1, maxLength: 30 }).filter((s) => !s.includes("\n")),
    model: fc.constantFrom("m1", "m2"),
  })
  .map((e) => ({
    id: e.id,
    schemaId: "attempt-eval",
    schemaVersion: 1,
    agent: "agy",
    model: e.model,
    promptId: "attempt-eval",
    promptVersion: 2,
    resultJson: JSON.stringify({
      summary: e.summary,
      time_complexity: "O(N)",
      space_complexity: "O(1)",
      bottlenecks: [],
      pitfalls: [],
      writeup_review: null,
      socratic_questions: ["Why?"],
    }),
    createdAt: e.createdAt,
  }));

describe("analyses properties", () => {
  it("exporting the same analysis twice reports unchanged on the second write", () => {
    const vault = tempDir("lubu-analysis-prop-");
    fc.assert(
      fc.property(fc.array(evalArb, { minLength: 1, maxLength: 5 }), (evaluations) => {
        const data: ProblemAnalysisData = {
          problem: {
            id: "cf:100A",
            site: "cf",
            code: "100A",
            name: "Test",
            url: null,
            summary: null,
            labels: ["math"],
          },
          attempts: [
            {
              id: 1,
              verdict: "WA",
              submittedAt: "2026-12-01T00:00:00.000Z",
              createdAt: "2026-12-01T00:00:00.000Z",
              sourceRef: null,
              commitSha: null,
              evaluations,
            },
          ],
        };
        const content = renderProblemAnalysis(data);
        const rel = analysisPath("cf", "100A");
        writeVaultFile(vault, rel, content, ["Análises"]);
        expect(writeVaultFile(vault, rel, content, ["Análises"])).toBe("unchanged");
      }),
      { numRuns: 50 },
    );
  });

  it("shuffling evaluation order does not change the rendered note", () => {
    fc.assert(
      fc.property(fc.array(evalArb, { minLength: 1, maxLength: 8 }), (evaluations) => {
        // Also simulate SQLite auto-increment ids assigned in reversed order.
        const reversed = [...evaluations].reverse().map((e, i) => ({ ...e, id: i + 1 }));
        const forward = evaluations.map((e, i) => ({ ...e, id: i + 1 }));
        const make = (evals: AnalysisEvaluation[]): ProblemAnalysisData => ({
          problem: {
            id: "cf:100A",
            site: "cf",
            code: "100A",
            name: "Test",
            url: null,
            summary: null,
            labels: [],
          },
          attempts: [
            {
              id: 1,
              verdict: "WA",
              submittedAt: "2026-12-01T00:00:00.000Z",
              createdAt: "2026-12-01T00:00:00.000Z",
              sourceRef: null,
              commitSha: null,
              evaluations: evals,
            },
          ],
        });
        expect(renderProblemAnalysis(make(reversed))).toBe(renderProblemAnalysis(make(forward)));
      }),
      { numRuns: 100 },
    );
  });

  it("analysisPath always stays inside Análises/ with a safe filename", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), fc.string({ maxLength: 30 }), (site, code) => {
        const rel = analysisPath(site, code);
        const parts = rel.split("/");
        expect(parts).toHaveLength(3);
        expect(parts[0]).toBe("Análises");
        expect(parts[1]).toMatch(/^[A-Za-z0-9._-]+$/);
        expect(parts[2]).toMatch(/^[A-Za-z0-9._-]+\.md$/);
        expect(parts[1]).not.toBe(".");
        expect(parts[1]).not.toBe("..");
        expect(parts[2]).not.toBe("..md");
        expect(parts[2]).not.toBe("...md");
      }),
      { numRuns: 200 },
    );
  });
});
