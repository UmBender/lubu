import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readFrontmatter } from "./frontmatter.ts";
import {
  analysisPath,
  exportAllAnalyses,
  exportProblemAnalysis,
  loadProblemAnalysis,
  renderProblemAnalysis,
  type ProblemAnalysisData,
} from "./analyses.ts";
import type { EvalAnswer } from "../agents/eval/schema.ts";
import type { HintResult } from "../agents/eval/hint-schema.ts";
import type { StressResult } from "../agents/eval/stress-schema.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";

const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const EVAL_RESULT: EvalAnswer = {
  summary: "Overflow risk on prefix sums.",
  time_complexity: "O(N log N)",
  space_complexity: "O(N)",
  bottlenecks: ["Repeated sorting inside the loop"],
  pitfalls: [
    { node_id: "pit-overflow", evidence: "int sum overflows 32-bit" },
    { node_id: "pit-off-by-one", evidence: "loop stops at n - 1" },
  ],
  writeup_review: {
    logical_gaps: ["Missing proof of monotonicity."],
    unclear_points: ["Base case is skipped."],
  },
  socratic_questions: ["Can the total exceed 2^31 - 1?", "What happens when n = 1?"],
};

const HINT_RESULT: HintResult = {
  level: 2,
  hint: "Check the upper bound of the binary search.",
  follow_up_question: "Which index is returned when every element is valid?",
  previous_question: "Is the predicate monotonic?",
  previous_answer: "Yes, after sorting.",
};

const STRESS_CE: StressResult = {
  unique_output: true,
  proposal: { generator_cpp: "int main(){}", brute_cpp: "int main(){}", max_tests: 100 },
  samples_checked: 2,
  tests: 17,
  stopped: "counterexample",
  counterexample: {
    failure: "WA",
    detail: "mismatch on line 1",
    input: "3\n1 2 3\n",
    expected: "6\n",
    actual: "5\n",
    seed: 42,
    size: 3,
  },
  socratic_questions: ["Why did your loop skip the last element?"],
};

const STRESS_NONE: StressResult = {
  unique_output: false,
  proposal: { generator_cpp: "int main(){}", brute_cpp: "int main(){}", max_tests: 50 },
  samples_checked: 0,
  tests: 50,
  stopped: "time",
  counterexample: null,
  socratic_questions: [],
};

const STRESS_DIRECT: StressResult = {
  unique_output: true,
  proposal: { input: "1\n0\n", expected_output: "0\n" },
  samples_checked: 0,
  tests: 1,
  stopped: "counterexample",
  counterexample: {
    failure: "RE",
    detail: "division by zero",
    input: "1\n0\n",
    expected: "0\n",
    actual: "",
    seed: null,
    size: null,
  },
  socratic_questions: ["What if x is zero?"],
};

function sampleData(): ProblemAnalysisData {
  return {
    problem: {
      id: "cf:2293B",
      site: "cf",
      code: "2293B",
      name: "Prefix Sum Game",
      url: "https://example.invalid/problem/2293B",
      summary: "Compute the largest valid prefix sum.",
      labels: ["binary-search", "idea-monotonicity"],
    },
    attempts: [
      {
        id: 2,
        verdict: "WA",
        submittedAt: "2026-12-10T18:00:00.000Z",
        createdAt: "2026-12-10T18:00:00.000Z",
        sourceRef: "contest/cf/2293/b.cpp",
        commitSha: "abc1234",
        evaluations: [
          {
            id: 10,
            schemaId: "attempt-eval",
            schemaVersion: 1,
            agent: "agy",
            model: "gemini-4-neon-high",
            promptId: "attempt-eval",
            promptVersion: 2,
            resultJson: JSON.stringify(EVAL_RESULT),
            createdAt: "2026-12-11T10:00:00.000Z",
          },
          {
            id: 11,
            schemaId: "attempt-hint",
            schemaVersion: 1,
            agent: "claude",
            model: "opus",
            promptId: "attempt-hint",
            promptVersion: 1,
            resultJson: JSON.stringify(HINT_RESULT),
            createdAt: "2026-12-11T11:00:00.000Z",
          },
          {
            id: 12,
            schemaId: "attempt-stress",
            schemaVersion: 1,
            agent: "agy",
            model: "gemini-4-neon-high",
            promptId: "attempt-stress",
            promptVersion: 1,
            resultJson: JSON.stringify(STRESS_CE),
            createdAt: "2026-12-11T12:00:00.000Z",
          },
        ],
      },
      {
        id: 1,
        verdict: "AC",
        submittedAt: null,
        createdAt: "2026-12-09T09:00:00.000Z",
        sourceRef: null,
        commitSha: null,
        evaluations: [
          {
            id: 13,
            schemaId: "attempt-stress",
            schemaVersion: 1,
            agent: "agy",
            model: "gemini-4-neon-high",
            promptId: "attempt-stress",
            promptVersion: 1,
            resultJson: JSON.stringify(STRESS_NONE),
            createdAt: "2026-12-09T10:00:00.000Z",
          },
        ],
      },
    ],
  };
}

describe("analysisPath", () => {
  it("analysisPath sanitizes unsafe characters in site and code", () => {
    expect(analysisPath("cf", "2293B")).toBe("Análises/cf/2293B.md");
    expect(analysisPath("atcoder", "abc380_a")).toBe("Análises/atcoder/abc380_a.md");
    expect(analysisPath("gempro", "a/b:c d?")).toBe("Análises/gempro/a_b_c_d_.md");
    expect(analysisPath("cf", "..")).toBe("Análises/cf/_.md");
    expect(analysisPath("cf", ".")).toBe("Análises/cf/_.md");
    expect(analysisPath("cf", "")).toBe("Análises/cf/_.md");
  });
});

describe("renderProblemAnalysis", () => {
  it("renderProblemAnalysis includes frontmatter metadata and sorted labels", () => {
    // Act
    const md = renderProblemAnalysis(sampleData());
    const fm = readFrontmatter(md);

    // Assert
    expect(fm.kind).toBe("mapping");
    if (fm.kind !== "mapping") return;
    expect(fm.data).toEqual({
      generated_by: "lubu",
      problem: "cf:2293B",
      name: "Prefix Sum Game",
      url: "https://example.invalid/problem/2293B",
      labels: ["binary-search", "idea-monotonicity"],
    });
    expect(md.endsWith("\n")).toBe(true);
    expect(md).toContain("# cf:2293B — Prefix Sum Game");
    expect(md).toContain("Link: https://example.invalid/problem/2293B");
    expect(md).toContain("## Resumo");
    expect(md).toContain("Compute the largest valid prefix sum.");
  });

  it("renderProblemAnalysis orders attempts newest first and evaluations oldest first", () => {
    // Arrange: reverse both arrays before rendering
    const original = sampleData();
    const reversed: ProblemAnalysisData = {
      problem: original.problem,
      attempts: [...original.attempts]
        .reverse()
        .map((a) => ({ ...a, evaluations: [...a.evaluations].reverse() })),
    };

    // Act
    const fromOriginal = renderProblemAnalysis(original);
    const fromReversed = renderProblemAnalysis(reversed);

    // Assert
    expect(fromReversed).toBe(fromOriginal);
    expect(fromOriginal.indexOf("## Tentativa #2 — WA (2026-12-10)")).toBeLessThan(
      fromOriginal.indexOf("## Tentativa #1 — AC (2026-12-09)"),
    );
    expect(fromOriginal.indexOf("### Avaliação (2026-12-11)")).toBeLessThan(
      fromOriginal.indexOf("### Dica nível 2 (2026-12-11)"),
    );
    expect(fromOriginal.indexOf("### Dica nível 2 (2026-12-11)")).toBeLessThan(
      fromOriginal.indexOf("### Stress test (2026-12-11)"),
    );
  });

  it("renderProblemAnalysis renders attempt-eval with pitfall wikilinks and plain fallbacks", () => {
    // Arrange
    const notesByNode = new Map<string, readonly string[]>([
      ["pit-overflow", ["Notas/Armadilhas/Overflow.md", "Notas/Z.md"]],
    ]);

    // Act
    const md = renderProblemAnalysis(sampleData(), notesByNode);

    // Assert
    expect(md).toContain("Arquivo: `contest/cf/2293/b.cpp` (commit `abc1234`)");
    expect(md).toContain(
      "agente: `agy` · modelo: `gemini-4-neon-high` · prompt: `attempt-eval v2`",
    );
    expect(md).toContain("2026-12-11T10:00:00.000Z");
    expect(md).toContain("**Resumo:** Overflow risk on prefix sums.");
    expect(md).toContain("**Complexidade:** tempo `O(N log N)`, espaço `O(N)`");
    expect(md).toContain("**Gargalos:**");
    expect(md).toContain("- Repeated sorting inside the loop");
    expect(md).toContain("**Armadilhas:**");
    expect(md).toContain("- [[Notas/Armadilhas/Overflow|pit-overflow]]: int sum overflows 32-bit");
    expect(md).toContain("- pit-off-by-one: loop stops at n - 1");
    expect(md).toContain("**Revisão do writeup:**");
    expect(md).toContain("- [lacuna] Missing proof of monotonicity.");
    expect(md).toContain("- [pouco claro] Base case is skipped.");
    expect(md).toContain("**Perguntas socráticas:**");
    expect(md).toContain("- Can the total exceed 2^31 - 1?");
  });

  it("renderProblemAnalysis renders attempt-hint with previous exchange", () => {
    // Act
    const md = renderProblemAnalysis(sampleData());

    // Assert
    expect(md).toContain("### Dica nível 2 (2026-12-11)");
    expect(md).toContain("agente: `claude` · modelo: `opus` · prompt: `attempt-hint v1`");
    expect(md).toContain("**Pergunta anterior:** Is the predicate monotonic?");
    expect(md).toContain("**Resposta anterior:** Yes, after sorting.");
    expect(md).toContain("**Dica:** Check the upper bound of the binary search.");
    expect(md).toContain("**Pergunta:** Which index is returned when every element is valid?");
  });

  it("renderProblemAnalysis renders attempt-stress counterexample and no-counterexample", () => {
    // Arrange
    const data = sampleData();
    const withDirect: ProblemAnalysisData = {
      ...data,
      attempts: [
        {
          id: 3,
          verdict: "RE",
          submittedAt: "2026-12-12T00:00:00.000Z",
          createdAt: "2026-12-12T00:00:00.000Z",
          sourceRef: "a.cpp",
          commitSha: null,
          evaluations: [
            {
              id: 20,
              schemaId: "attempt-stress",
              schemaVersion: 1,
              agent: "agy",
              model: "m",
              promptId: "attempt-stress",
              promptVersion: 1,
              resultJson: JSON.stringify(STRESS_DIRECT),
              createdAt: "2026-12-12T01:00:00.000Z",
            },
          ],
        },
        ...data.attempts,
      ],
    };

    // Act
    const md = renderProblemAnalysis(withDirect);

    // Assert: generator counterexample
    expect(md).toContain("Contraexemplo: `WA` (caso 17, tamanho 3, seed `42`)");
    expect(md).toContain("**Entrada mínima:**");
    expect(md).toContain("3\n1 2 3");
    expect(md).toContain("**Saída esperada:**");
    expect(md).toContain("**Sua saída:**");
    expect(md).toContain("**Detalhe:** mismatch on line 1");
    expect(md).toContain("- Why did your loop skip the last element?");

    // Assert: direct counterexample
    expect(md).toContain("Contraexemplo: `RE` (entrada direta)");
    expect(md).toContain("**Detalhe:** division by zero");
    expect(md).toContain("- What if x is zero?");

    // Assert: no counterexample + time limit
    expect(md).toContain("Sem contraexemplo em 50 caso(s) (limite de tempo atingido).");
  });

  it("renderProblemAnalysis uses a dynamic code fence for stress inputs with backticks", () => {
    // Arrange
    const weird: StressResult = {
      ...STRESS_CE,
      counterexample: {
        ...STRESS_CE.counterexample!,
        input: "```\nhello\n```\n",
      },
    };
    const data: ProblemAnalysisData = {
      problem: sampleData().problem,
      attempts: [
        {
          id: 1,
          verdict: "WA",
          submittedAt: "2026-12-10T00:00:00.000Z",
          createdAt: "2026-12-10T00:00:00.000Z",
          sourceRef: null,
          commitSha: null,
          evaluations: [
            {
              id: 1,
              schemaId: "attempt-stress",
              schemaVersion: 1,
              agent: "agy",
              model: "m",
              promptId: "attempt-stress",
              promptVersion: 1,
              resultJson: JSON.stringify(weird),
              createdAt: "2026-12-10T01:00:00.000Z",
            },
          ],
        },
      ],
    };

    // Act
    const md = renderProblemAnalysis(data);

    // Assert
    expect(md).toContain("````\n```\nhello\n```\n````");
  });

  it("renderProblemAnalysis records unknown or malformed evaluations without failing", () => {
    // Arrange
    const data: ProblemAnalysisData = {
      problem: {
        id: "local:custom",
        site: "local",
        code: "custom",
        name: null,
        url: null,
        summary: null,
        labels: [],
      },
      attempts: [
        {
          id: 1,
          verdict: "WA",
          submittedAt: null,
          createdAt: "2026-12-10T00:00:00.000Z",
          sourceRef: null,
          commitSha: "deadbeef",
          evaluations: [
            {
              id: 1,
              schemaId: "future-schema",
              schemaVersion: 9,
              agent: "agy",
              model: "m",
              promptId: "future",
              promptVersion: 9,
              resultJson: "{}",
              createdAt: "2026-12-10T01:00:00.000Z",
            },
            {
              id: 2,
              schemaId: "attempt-eval",
              schemaVersion: 1,
              agent: "agy",
              model: "m",
              promptId: "attempt-eval",
              promptVersion: 2,
              resultJson: "{not json",
              createdAt: "2026-12-10T02:00:00.000Z",
            },
          ],
        },
      ],
    };

    // Act
    const md = renderProblemAnalysis(data);

    // Assert
    expect(md).toContain("# local:custom\n");
    expect(md).toContain("Commit: `deadbeef`");
    expect(md).toContain("Avaliação não reconhecida (`future-schema v9`)");
    expect(md).toContain("Avaliação inválida (`attempt-eval v1`)");
    expect(md).not.toContain("## Resumo");
    expect(md).not.toContain("Link:");
  });

  it("renderProblemAnalysis includes only the link and stored summary without full solution code", () => {
    // Act
    const md = renderProblemAnalysis(sampleData());

    // Assert
    expect(md).toContain("https://example.invalid/problem/2293B");
    expect(md).toContain("Compute the largest valid prefix sum.");
    expect(md).not.toContain("#include");
    expect(md).not.toContain("int main");
    expect(md).not.toContain("generator_cpp");
    expect(md).not.toContain("brute_cpp");
  });
});

describe("loadProblemAnalysis and export helpers", () => {
  it("loadProblemAnalysis follows problem aliases and computes effective labels", async () => {
    // Arrange
    const db = openDatabase(":memory:");
    await migrateToLatest(db);
    const taxonomy = loadTaxonomy();
    const now = "2026-12-10T00:00:00.000Z";
    await db
      .insertInto("problem")
      .values({
        id: "cf:2293B",
        site: "cf",
        code: "2293B",
        name: "Prefix Sum Game",
        url: "https://example.invalid/problem/2293B",
        summary: "Stored summary.",
        created_at: now,
        updated_at: now,
      })
      .execute();
    await db
      .insertInto("problem_alias")
      .values({
        alias: "local:round-2293-b",
        problem_id: "cf:2293B",
        source: "lubu-fix",
        created_at: now,
      })
      .execute();
    await db
      .insertInto("problem_label")
      .values([
        {
          problem_id: "cf:2293B",
          node_id: "binary-search",
          role: "primary",
          confidence: 1,
          source: "manual",
          taxonomy_version: taxonomy.version,
          created_at: now,
        },
        {
          problem_id: "cf:2293B",
          node_id: "greedy",
          role: "primary",
          confidence: 0.9,
          source: "judge-tag",
          taxonomy_version: taxonomy.version,
          created_at: now,
        },
      ])
      .execute();
    const attempt = await db
      .insertInto("attempt")
      .values({
        problem_id: "cf:2293B",
        origin: "commit",
        verdict: "WA",
        submitted_at: now,
        submitted_at_precision: "exact",
        source_ref: "contest/cf/2293/b.cpp",
        commit_sha: "abc1234",
        created_at: now,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const run = await db
      .insertInto("agent_run")
      .values({
        agent: "agy",
        model: "gemini-4-neon-high",
        prompt_id: "attempt-eval",
        prompt_version: 2,
        input_sha256: "0".repeat(64),
        status: "ok",
        output_json: JSON.stringify(EVAL_RESULT),
        started_at: now,
        finished_at: now,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const run2 = await db
      .insertInto("agent_run")
      .values({
        agent: "claude",
        model: "opus",
        prompt_id: "attempt-hint",
        prompt_version: 1,
        input_sha256: "1".repeat(64),
        status: "ok",
        output_json: JSON.stringify(HINT_RESULT),
        started_at: now,
        finished_at: now,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("evaluation")
      .values([
        {
          attempt_id: attempt.id,
          agent_run_id: run.id,
          schema_id: "attempt-eval",
          schema_version: 1,
          result_json: JSON.stringify(EVAL_RESULT),
          created_at: "2026-12-10T01:00:00.000Z",
        },
        {
          attempt_id: attempt.id,
          agent_run_id: run2.id,
          schema_id: "attempt-hint",
          schema_version: 1,
          result_json: JSON.stringify(HINT_RESULT),
          created_at: "2026-12-10T02:00:00.000Z",
        },
      ])
      .execute();
    await db
      .insertInto("problem")
      .values({
        id: "cf:0000A",
        site: "cf",
        code: "0000A",
        created_at: now,
        updated_at: now,
      })
      .execute();

    try {
      // Act
      const data = await loadProblemAnalysis(db, "local:round-2293-b", taxonomy);
      const missing = await loadProblemAnalysis(db, "cf:9999Z", taxonomy);
      const unevaluated = await loadProblemAnalysis(db, "cf:0000A", taxonomy);

      // Assert
      expect(missing).toBeNull();
      expect(unevaluated).toBeNull();
      expect(data).not.toBeNull();
      expect(data?.problem.id).toBe("cf:2293B");
      expect(data?.problem.labels).toEqual(["binary-search", "greedy"]);
      expect(data?.attempts).toHaveLength(1);
      expect(data?.attempts[0]?.evaluations).toHaveLength(2);

      // Export to temp vault with pitfall note
      const vault = tempDir("lubu-analysis-vault-");
      mkdirSync(join(vault, "Notas"), { recursive: true });
      writeFileSync(
        join(vault, "Notas/Overflow.md"),
        "---\nlubu: [pit-overflow]\n---\n# Overflow\n",
      );

      const exported = await exportProblemAnalysis({
        db,
        vault,
        taxonomy,
        problemId: "local:round-2293-b",
      });
      expect(exported?.item).toEqual({
        problemId: "cf:2293B",
        path: "Análises/cf/2293B.md",
        status: "created",
      });
      const written = readFileSync(join(vault, "Análises/cf/2293B.md"), "utf8");
      expect(written).toContain("[[Notas/Overflow|pit-overflow]]");

      // Dry-run and real exportAllAnalyses
      const dry = await exportAllAnalyses({ db, vault, taxonomy, dryRun: true });
      expect(dry.items).toEqual([
        { problemId: "cf:2293B", path: "Análises/cf/2293B.md", status: "unchanged" },
      ]);
      const real = await exportAllAnalyses({
        db,
        vault,
        taxonomy,
        problemId: "local:round-2293-b",
      });
      expect(real.items).toEqual([
        { problemId: "cf:2293B", path: "Análises/cf/2293B.md", status: "unchanged" },
      ]);
      expect(
        await exportProblemAnalysis({ db, vault, taxonomy, problemId: "cf:9999Z" }),
      ).toBeNull();
    } finally {
      await db.destroy();
    }
  });

  it("renderProblemAnalysis handles minimal eval, hint, stress, invalid schema and tie-breakers", () => {
    // Arrange
    const minimalEval: EvalAnswer = {
      summary: "Clean.",
      time_complexity: "O(1)",
      space_complexity: "O(1)",
      bottlenecks: [],
      pitfalls: [],
      writeup_review: { logical_gaps: [], unclear_points: [] },
      socratic_questions: ["Any edge case?"],
    };
    const minimalHint: HintResult = {
      level: 1,
      hint: "Look at parity.",
      follow_up_question: "Does parity change?",
      previous_question: null,
      previous_answer: null,
    };
    const stressDirectNone: StressResult = {
      unique_output: true,
      proposal: { input: "1\n", expected_output: "1\n" },
      samples_checked: 0,
      tests: 1,
      stopped: "tests",
      counterexample: null,
      socratic_questions: [],
    };
    const stressGenNone: StressResult = {
      unique_output: true,
      proposal: { generator_cpp: "int main(){}", brute_cpp: "int main(){}", max_tests: 10 },
      samples_checked: 0,
      tests: 10,
      stopped: "tests",
      counterexample: null,
      socratic_questions: [],
    };
    const stressMultiNoDetail: StressResult = {
      unique_output: false,
      proposal: { generator_cpp: "int main(){}", brute_cpp: "int main(){}", max_tests: 10 },
      samples_checked: 0,
      tests: 2,
      stopped: "counterexample",
      counterexample: {
        failure: "TLE",
        detail: "",
        input: "5\n",
        expected: "1\n",
        actual: "",
        seed: 7,
        size: 5,
      },
      socratic_questions: [],
    };
    const baseEval = {
      schemaVersion: 1,
      agent: "agy",
      model: "m1",
      promptId: "p",
      promptVersion: 1,
      createdAt: "2026-12-10T01:00:00.000Z",
    };
    const data: ProblemAnalysisData = {
      problem: sampleData().problem,
      attempts: [
        {
          id: 1,
          verdict: "WA",
          submittedAt: null,
          createdAt: "2026-12-10T00:00:00.000Z",
          sourceRef: null,
          commitSha: null,
          evaluations: [
            { ...baseEval, id: 1, schemaId: "attempt-eval", resultJson: "{}" },
            { ...baseEval, id: 12, schemaId: "attempt-hint", resultJson: "{}" },
            { ...baseEval, id: 13, schemaId: "attempt-stress", resultJson: "{}" },
            {
              ...baseEval,
              id: 2,
              schemaId: "attempt-eval",
              resultJson: JSON.stringify(minimalEval),
            },
            {
              ...baseEval,
              id: 3,
              schemaId: "attempt-eval",
              agent: "claude",
              resultJson: JSON.stringify(minimalEval),
            },
            {
              ...baseEval,
              id: 4,
              schemaId: "attempt-eval",
              model: "m2",
              resultJson: JSON.stringify(minimalEval),
            },
            {
              ...baseEval,
              id: 5,
              schemaId: "attempt-eval",
              promptVersion: 2,
              resultJson: JSON.stringify(minimalEval),
            },
            {
              ...baseEval,
              id: 6,
              schemaId: "attempt-hint",
              resultJson: JSON.stringify(minimalHint),
            },
            {
              ...baseEval,
              id: 7,
              schemaId: "attempt-stress",
              resultJson: JSON.stringify(stressDirectNone),
            },
            {
              ...baseEval,
              id: 8,
              schemaId: "attempt-stress",
              resultJson: JSON.stringify(stressGenNone),
            },
            {
              ...baseEval,
              id: 9,
              schemaId: "attempt-stress",
              resultJson: JSON.stringify(stressMultiNoDetail),
            },
            {
              ...baseEval,
              id: 10,
              schemaId: "attempt-eval",
              resultJson: JSON.stringify(minimalEval),
            },
          ],
        },
        {
          id: 2,
          verdict: "AC",
          submittedAt: null,
          createdAt: "2026-12-10T00:00:00.000Z",
          sourceRef: "a.cpp",
          commitSha: null,
          evaluations: [
            {
              ...baseEval,
              id: 11,
              schemaId: "attempt-hint",
              resultJson: JSON.stringify(minimalHint),
            },
          ],
        },
      ],
    };

    // Act
    const md = renderProblemAnalysis(data);

    // Assert
    expect(md.indexOf("## Tentativa #2")).toBeLessThan(md.indexOf("## Tentativa #1"));
    expect(md).toContain("Avaliação inválida (`attempt-eval v1`)");
    expect(md).not.toContain("**Gargalos:**");
    expect(md).not.toContain("**Armadilhas:**");
    expect(md).not.toContain("**Revisão do writeup:**");
    expect(md).not.toContain("**Pergunta anterior:**");
    expect(md).not.toContain("**Resposta anterior:**");
    expect(md).toContain("Sem contraexemplo na entrada fornecida pelo agente.");
    expect(md).toContain("Sem contraexemplo em 10 caso(s).");
    expect(md).toContain("**Uma saída válida:**");
    expect(md).not.toContain("**Detalhe:**");
  });
});
