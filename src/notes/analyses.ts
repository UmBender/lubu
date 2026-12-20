import type { Kysely } from "kysely";
import { stringify } from "yaml";
import { HINT_SCHEMA_ID, HintResultSchema } from "../agents/eval/hint-schema.ts";
import { EVAL_SCHEMA_ID, EvalAnswerSchema } from "../agents/eval/schema.ts";
import { STRESS_SCHEMA_ID, StressResultSchema } from "../agents/eval/stress-schema.ts";
import { followAlias } from "../ingest/problem-rows.ts";
import { effectiveLabels } from "../skills/credit.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { compareCodeUnits, readVault, type NotesWarning } from "./vault.ts";
import { previewVaultFile, writeVaultFile, type WriteVaultResult } from "./write.ts";

// Problem analysis notes in `Análises/<site>/<code>.md` (ADR-T26-1).

export const ANALYSES_FOLDER = "Análises";

export interface AnalysisProblem {
  id: string;
  site: string;
  code: string;
  name: string | null;
  url: string | null;
  summary: string | null;
  labels: readonly string[];
}

export interface AnalysisEvaluation {
  id: number;
  schemaId: string;
  schemaVersion: number;
  agent: string;
  model: string;
  promptId: string;
  promptVersion: number;
  resultJson: string;
  createdAt: string;
}

export interface AnalysisAttempt {
  id: number;
  verdict: string;
  submittedAt: string | null;
  createdAt: string;
  sourceRef: string | null;
  commitSha: string | null;
  evaluations: readonly AnalysisEvaluation[];
}

export interface ProblemAnalysisData {
  problem: AnalysisProblem;
  attempts: readonly AnalysisAttempt[];
}

export interface ExportAnalysisItem {
  problemId: string;
  path: string;
  status: WriteVaultResult;
}

export interface ExportAnalysesResult {
  items: readonly ExportAnalysisItem[];
  warnings: readonly NotesWarning[];
}

export interface ExportProblemAnalysisOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  problemId: string;
}

export interface ExportAllAnalysesOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  problemId?: string;
  dryRun?: boolean;
}

function sanitizeSegment(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9._-]/g, "_");
  return cleaned === "" || cleaned === "." || cleaned === ".." ? "_" : cleaned;
}

/** `Análises/<site>/<code>.md` with unsafe characters replaced by `_`. */
export function analysisPath(site: string, code: string): string {
  return `${ANALYSES_FOLDER}/${sanitizeSegment(site)}/${sanitizeSegment(code)}.md`;
}

function compareAttempts(a: AnalysisAttempt, b: AnalysisAttempt): number {
  return (
    Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
    compareCodeUnits(b.createdAt, a.createdAt) ||
    b.id - a.id
  );
}

function compareEvaluations(a: AnalysisEvaluation, b: AnalysisEvaluation): number {
  // Tie-break on the content before id so insertion order never changes the note (AC-7).
  return (
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    compareCodeUnits(a.createdAt, b.createdAt) ||
    compareCodeUnits(a.schemaId, b.schemaId) ||
    compareCodeUnits(a.agent, b.agent) ||
    compareCodeUnits(a.model, b.model) ||
    a.promptVersion - b.promptVersion ||
    compareCodeUnits(a.resultJson, b.resultJson) ||
    a.id - b.id
  );
}

function formatPitfall(
  nodeId: string,
  notesByNode: ReadonlyMap<string, readonly string[]> | undefined,
): string {
  const first = notesByNode?.get(nodeId)?.[0];
  if (first === undefined) return nodeId;
  return `[[${first.replace(/\.md$/, "")}|${nodeId}]]`;
}

function codeFence(text: string): string {
  const runs = text.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 2);
  return "`".repeat(longest + 1);
}

function evalMeta(ev: AnalysisEvaluation): string {
  return `- ${ev.createdAt} · agente: \`${ev.agent}\` · modelo: \`${ev.model}\` · prompt: \`${ev.promptId} v${ev.promptVersion}\``;
}

function parseJson(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

function renderEvaluationBlock(
  ev: AnalysisEvaluation,
  notesByNode: ReadonlyMap<string, readonly string[]> | undefined,
): string[] {
  const day = ev.createdAt.slice(0, 10);
  const meta = evalMeta(ev);
  if (ev.schemaId !== EVAL_SCHEMA_ID && ev.schemaId !== HINT_SCHEMA_ID && ev.schemaId !== STRESS_SCHEMA_ID) {
    return [`### Avaliação não reconhecida (\`${ev.schemaId} v${ev.schemaVersion}\`)`, "", meta];
  }
  const raw = parseJson(ev.resultJson);
  if (!raw.ok) {
    return [`### Avaliação inválida (\`${ev.schemaId} v${ev.schemaVersion}\`)`, "", meta];
  }
  if (ev.schemaId === EVAL_SCHEMA_ID) {
    const parsed = EvalAnswerSchema.safeParse(raw.value);
    if (!parsed.success) {
      return [`### Avaliação inválida (\`${ev.schemaId} v${ev.schemaVersion}\`)`, "", meta];
    }
    const r = parsed.data;
    const lines = [
      `### Avaliação (${day})`,
      "",
      meta,
      "",
      `**Resumo:** ${r.summary}`,
      `**Complexidade:** tempo \`${r.time_complexity}\`, espaço \`${r.space_complexity}\``,
    ];
    if (r.bottlenecks.length > 0) {
      lines.push("", "**Gargalos:**", ...r.bottlenecks.map((b) => `- ${b}`));
    }
    if (r.pitfalls.length > 0) {
      lines.push(
        "",
        "**Armadilhas:**",
        ...r.pitfalls.map((p) => `- ${formatPitfall(p.node_id, notesByNode)}: ${p.evidence}`),
      );
    }
    if (
      r.writeup_review !== null &&
      (r.writeup_review.logical_gaps.length > 0 || r.writeup_review.unclear_points.length > 0)
    ) {
      lines.push(
        "",
        "**Revisão do writeup:**",
        ...r.writeup_review.logical_gaps.map((g) => `- [lacuna] ${g}`),
        ...r.writeup_review.unclear_points.map((u) => `- [pouco claro] ${u}`),
      );
    }
    lines.push("", "**Perguntas socráticas:**", ...r.socratic_questions.map((q) => `- ${q}`));
    return lines;
  }
  if (ev.schemaId === HINT_SCHEMA_ID) {
    const parsed = HintResultSchema.safeParse(raw.value);
    if (!parsed.success) {
      return [`### Avaliação inválida (\`${ev.schemaId} v${ev.schemaVersion}\`)`, "", meta];
    }
    const r = parsed.data;
    const lines = [`### Dica nível ${r.level} (${day})`, "", meta, ""];
    if (r.previous_question !== null) lines.push(`**Pergunta anterior:** ${r.previous_question}`);
    if (r.previous_answer !== null) lines.push(`**Resposta anterior:** ${r.previous_answer}`);
    lines.push(`**Dica:** ${r.hint}`, `**Pergunta:** ${r.follow_up_question}`);
    return lines;
  }
  const parsed = StressResultSchema.safeParse(raw.value);
  if (!parsed.success) {
    return [`### Avaliação inválida (\`${ev.schemaId} v${ev.schemaVersion}\`)`, "", meta];
  }
  const r = parsed.data;
  const lines = [`### Stress test (${day})`, "", meta, ""];
  const found = r.counterexample;
  if (found === null) {
    const direct = "input" in r.proposal;
    const tail = r.stopped === "time" ? " (limite de tempo atingido)" : "";
    lines.push(
      direct
        ? "- Sem contraexemplo na entrada fornecida pelo agente."
        : `- Sem contraexemplo em ${r.tests} caso(s)${tail}.`,
    );
  } else {
    const direct = "input" in r.proposal;
    lines.push(
      direct
        ? `- Contraexemplo: \`${found.failure}\` (entrada direta)`
        : `- Contraexemplo: \`${found.failure}\` (caso ${r.tests}, tamanho ${found.size}, seed \`${found.seed}\`)`,
    );
    const pushBlock = (label: string, text: string) => {
      const body = text.trimEnd();
      const fence = codeFence(body);
      lines.push("", `**${label}:**`, fence, body, fence);
    };
    pushBlock("Entrada mínima", found.input);
    pushBlock(r.unique_output ? "Saída esperada" : "Uma saída válida", found.expected);
    pushBlock("Sua saída", found.actual);
    if (found.detail !== "") lines.push("", `**Detalhe:** ${found.detail}`);
  }
  if (r.socratic_questions.length > 0) {
    lines.push("", "**Perguntas socráticas:**", ...r.socratic_questions.map((q) => `- ${q}`));
  }
  return lines;
}

function renderFrontmatter(problem: AnalysisProblem): string {
  const data: Record<string, unknown> = {
    generated_by: "lubu",
    problem: problem.id,
  };
  if (problem.name !== null) data["name"] = problem.name;
  if (problem.url !== null) data["url"] = problem.url;
  data["labels"] = [...problem.labels].sort(compareCodeUnits);
  return `---\n${stringify(data, { lineWidth: 0 })}---`;
}

/** Deterministic Markdown note for one problem's evaluated attempts. */
export function renderProblemAnalysis(
  data: ProblemAnalysisData,
  notesByNode?: ReadonlyMap<string, readonly string[]>,
): string {
  const { problem } = data;
  const title = problem.name === null ? `# ${problem.id}` : `# ${problem.id} — ${problem.name}`;
  const blocks: string[] = [renderFrontmatter(problem), "", title];
  if (problem.url !== null) blocks.push("", `Link: ${problem.url}`);
  blocks.push("", "> Gerado pelo lubu. Regerar com `lubu vault export --analyses`.");
  if (problem.summary !== null) {
    blocks.push("", "## Resumo", "", problem.summary);
  }
  const attempts = [...data.attempts].sort(compareAttempts);
  for (const attempt of attempts) {
    const day = (attempt.submittedAt ?? attempt.createdAt).slice(0, 10);
    blocks.push("", `## Tentativa #${attempt.id} — ${attempt.verdict} (${day})`);
    const details: string[] = [];
    if (attempt.sourceRef !== null) {
      const commit = attempt.commitSha === null ? "" : ` (commit \`${attempt.commitSha}\`)`;
      details.push(`- Arquivo: \`${attempt.sourceRef}\`${commit}`);
    } else if (attempt.commitSha !== null) {
      details.push(`- Commit: \`${attempt.commitSha}\``);
    }
    if (details.length > 0) blocks.push("", ...details);
    const evals = [...attempt.evaluations].sort(compareEvaluations);
    for (const ev of evals) {
      blocks.push("", ...renderEvaluationBlock(ev, notesByNode));
    }
  }
  return `${blocks.join("\n")}\n`;
}

/** Loads a problem (following aliases), its effective labels, and evaluated attempts. */
export async function loadProblemAnalysis(
  db: Kysely<Database>,
  problemId: string,
  taxonomy: Taxonomy,
): Promise<ProblemAnalysisData | null> {
  const canonicalId = await followAlias(db, problemId);
  const problem = await db
    .selectFrom("problem")
    .select(["id", "site", "code", "name", "url", "summary"])
    .where("id", "=", canonicalId)
    .executeTakeFirst();
  if (problem === undefined) return null;

  const evalRows = await db
    .selectFrom("evaluation as e")
    .innerJoin("attempt as a", "a.id", "e.attempt_id")
    .innerJoin("agent_run as r", "r.id", "e.agent_run_id")
    .select([
      "a.id as attempt_id",
      "a.verdict as attempt_verdict",
      "a.submitted_at as attempt_submitted_at",
      "a.created_at as attempt_created_at",
      "a.source_ref as attempt_source_ref",
      "a.commit_sha as attempt_commit_sha",
      "e.id as eval_id",
      "e.schema_id",
      "e.schema_version",
      "e.result_json",
      "e.created_at as eval_created_at",
      "r.agent",
      "r.model",
      "r.prompt_id",
      "r.prompt_version",
    ])
    .where("a.problem_id", "=", canonicalId)
    .execute();
  if (evalRows.length === 0) return null;

  const labelRows = await db
    .selectFrom("problem_label")
    .select(["problem_id", "node_id", "role", "confidence", "source", "agent_run_id"])
    .where("problem_id", "=", canonicalId)
    .execute();
  const effective = effectiveLabels(
    labelRows.map((l) => ({
      problemId: l.problem_id,
      nodeId: l.node_id,
      role: l.role,
      confidence: l.confidence,
      source: l.source,
      agentRunId: l.agent_run_id,
    })),
    taxonomy,
  );
  const labels = (effective.get(canonicalId) ?? []).map((l) => l.nodeId);

  const byAttempt = new Map<
    number,
    {
      id: number;
      verdict: string;
      submittedAt: string | null;
      createdAt: string;
      sourceRef: string | null;
      commitSha: string | null;
      evaluations: AnalysisEvaluation[];
    }
  >();
  for (const row of evalRows) {
    let attempt = byAttempt.get(row.attempt_id);
    if (attempt === undefined) {
      attempt = {
        id: row.attempt_id,
        verdict: row.attempt_verdict,
        submittedAt: row.attempt_submitted_at,
        createdAt: row.attempt_created_at,
        sourceRef: row.attempt_source_ref,
        commitSha: row.attempt_commit_sha,
        evaluations: [],
      };
      byAttempt.set(row.attempt_id, attempt);
    }
    attempt.evaluations.push({
      id: row.eval_id,
      schemaId: row.schema_id,
      schemaVersion: row.schema_version,
      agent: row.agent,
      model: row.model,
      promptId: row.prompt_id,
      promptVersion: row.prompt_version,
      resultJson: row.result_json,
      createdAt: row.eval_created_at,
    });
  }

  return {
    problem: {
      id: problem.id,
      site: problem.site,
      code: problem.code,
      name: problem.name,
      url: problem.url,
      summary: problem.summary,
      labels,
    },
    attempts: [...byAttempt.values()].sort(compareAttempts),
  };
}

/** Exports one problem's analysis note into the vault; null when it has no evaluations. */
export async function exportProblemAnalysis(
  options: ExportProblemAnalysisOptions,
): Promise<{ item: ExportAnalysisItem; warnings: readonly NotesWarning[] } | null> {
  const { db, vault, taxonomy, problemId } = options;
  const data = await loadProblemAnalysis(db, problemId, taxonomy);
  if (data === null) return null;
  const index = readVault(vault, taxonomy);
  const path = analysisPath(data.problem.site, data.problem.code);
  const status = writeVaultFile(vault, path, renderProblemAnalysis(data, index.byNode), [
    ANALYSES_FOLDER,
  ]);
  return { item: { problemId: data.problem.id, path, status }, warnings: index.warnings };
}

/** Exports all evaluated problems (or one problem) into the vault. */
export async function exportAllAnalyses(
  options: ExportAllAnalysesOptions,
): Promise<ExportAnalysesResult> {
  const { db, vault, taxonomy, problemId, dryRun } = options;
  const index = readVault(vault, taxonomy);
  let ids: string[];
  if (problemId !== undefined) {
    ids = [await followAlias(db, problemId)];
  } else {
    const rows = await db
      .selectFrom("evaluation as e")
      .innerJoin("attempt as a", "a.id", "e.attempt_id")
      .select("a.problem_id")
      .distinct()
      .execute();
    ids = rows.map((r) => r.problem_id).sort(compareCodeUnits);
  }
  const write = dryRun === true ? previewVaultFile : writeVaultFile;
  const items: ExportAnalysisItem[] = [];
  for (const id of ids) {
    const data = await loadProblemAnalysis(db, id, taxonomy);
    if (data === null) continue;
    const path = analysisPath(data.problem.site, data.problem.code);
    const status = write(vault, path, renderProblemAnalysis(data, index.byNode), [ANALYSES_FOLDER]);
    items.push({ problemId: data.problem.id, path, status });
  }
  return { items, warnings: index.warnings };
}
