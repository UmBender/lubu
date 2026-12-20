import {
  chmodSync,
  lstatSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, sep } from "node:path";
import type { Kysely } from "kysely";
import { EVAL_SCHEMA_ID } from "../agents/eval/schema.ts";
import { effectiveLabels } from "../skills/credit.ts";
import { parsePitfallNodes } from "../skills/pitfalls.ts";
import { DEFAULT_NOTES_BLOCK_PROBLEMS } from "../store/config.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import { analysisPath } from "./analyses.ts";
import { lubuIds } from "./frontmatter.ts";
import {
  compareCodeUnits,
  indexNotes,
  LUBU_VAULT_FOLDERS,
  walkVault,
  type NotesWarning,
} from "./vault.ts";

// Generated block between markers inside owner technique notes (ADR-T28-1).

export const BLOCK_START_MARKER = "<!-- lubu:start -->";
export const BLOCK_END_MARKER = "<!-- lubu:end -->";

export type SpliceResult = { ok: true; text: string } | { ok: false; reason: string };

export interface NodeSkillSnapshot {
  value: number;
  uncertainty: number | null;
  evidenceCount: number;
  computedAt: string;
}

export interface NodeSolvedProblem {
  id: string;
  site: string;
  code: string;
  name: string | null;
  solvedAt: string;
  /** Relative path `Análises/<site>/<code>.md` when the file exists in the vault, else null. */
  analysisPath: string | null;
}

export interface NodePitfallCount {
  nodeId: string;
  count: number;
}

export interface NodeBlockData {
  nodeId: string;
  nodeName: string;
  estimate: NodeSkillSnapshot | null;
  problems: readonly NodeSolvedProblem[];
  totalSolved: number;
  pitfalls: readonly NodePitfallCount[];
}

export interface NoteBlockItem {
  path: string;
  status: "changed" | "unchanged";
}

export interface RefusedNote {
  path: string;
  reason: string;
}

export interface LoadNoteBlockDataOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  nodeIds: readonly string[];
  problemLimit: number;
}

export interface ExportNoteBlocksOptions {
  db: Kysely<Database>;
  vault: string;
  taxonomy: Taxonomy;
  problemLimit?: number;
  dryRun?: boolean;
}

export interface ExportNoteBlocksResult {
  items: readonly NoteBlockItem[];
  refused: readonly RefusedNote[];
  warnings: readonly NotesWarning[];
}

interface LineSpan {
  content: string;
  start: number;
  nextStart: number;
}

const START_LINE = /^[ \t]*<!-- lubu:start -->[ \t]*$/;
const END_LINE = /^[ \t]*<!-- lubu:end -->[ \t]*$/;
const OPEN_BACKTICK = /^ {0,3}(`{3,})[^`]*$/;
const OPEN_TILDE = /^ {0,3}(~{3,}).*$/;
const CLOSE_BACKTICK = /^ {0,3}(`{3,})[ \t]*$/;
const CLOSE_TILDE = /^ {0,3}(~{3,})[ \t]*$/;
const LUBU_TOP_FOLDERS = new Set<string>(LUBU_VAULT_FOLDERS.map((f) => f.normalize("NFC")));

function scanLines(text: string): LineSpan[] {
  const lines: LineSpan[] = [];
  let i = 0;
  while (i < text.length) {
    const nl = text.indexOf("\n", i);
    if (nl === -1) {
      lines.push({ content: text.slice(i), start: i, nextStart: text.length });
      break;
    }
    const lineEnd = nl > i && text[nl - 1] === "\r" ? nl - 1 : nl;
    lines.push({ content: text.slice(i, lineEnd), start: i, nextStart: nl + 1 });
    i = nl + 1;
  }
  return lines;
}

function lineText(line: LineSpan, index: number): string {
  return index === 0 ? line.content.replace(/^\uFEFF/, "") : line.content;
}

function findFrontmatterEnd(lines: readonly LineSpan[]): number {
  if (lines.length < 2 || lineText(lines[0] as LineSpan, 0).trimEnd() !== "---") return -1;
  for (let i = 1; i < lines.length; i++) {
    if ((lines[i] as LineSpan).content.trimEnd() === "---") return i;
  }
  return -1;
}

/** Replaces the text between markers (or appends the block), preserving outside bytes verbatim. */
export function spliceLubuBlock(text: string, innerLines: readonly string[]): SpliceResult {
  const lines = scanLines(text);
  const frontmatterEnd = findFrontmatterEnd(lines);
  let fence: { char: "`" | "~"; len: number } | null = null;
  let startLine: LineSpan | null = null;
  let endLine: LineSpan | null = null;

  for (let i = 0; i < lines.length; i++) {
    const span = lines[i] as LineSpan;
    const current = lineText(span, i);
    const isStart = START_LINE.test(current);
    const isEnd = END_LINE.test(current);

    if (i <= frontmatterEnd) {
      if (isStart || isEnd) return { ok: false, reason: "marker inside frontmatter" };
      continue;
    }
    if (fence !== null) {
      const close = (fence.char === "`" ? CLOSE_BACKTICK : CLOSE_TILDE).exec(current);
      if (close !== null && (close[1] as string).length >= fence.len) {
        fence = null;
        continue;
      }
      if (isStart || isEnd) return { ok: false, reason: "marker inside fenced code block" };
      continue;
    }
    const openTick = OPEN_BACKTICK.exec(current);
    if (openTick !== null) {
      fence = { char: "`", len: (openTick[1] as string).length };
      continue;
    }
    const openTilde = OPEN_TILDE.exec(current);
    if (openTilde !== null) {
      fence = { char: "~", len: (openTilde[1] as string).length };
      continue;
    }
    if (isStart) {
      if (startLine !== null) return { ok: false, reason: "duplicate lubu marker" };
      startLine = span;
    } else if (isEnd) {
      if (endLine !== null) return { ok: false, reason: "duplicate lubu marker" };
      endLine = span;
    }
  }

  if (startLine !== null && endLine === null) {
    return { ok: false, reason: `unmatched ${BLOCK_START_MARKER} marker` };
  }
  if (startLine === null && endLine !== null) {
    return { ok: false, reason: `unmatched ${BLOCK_END_MARKER} marker` };
  }

  const eol = /\r?\n/.exec(text)?.[0] ?? "\n";
  const body = innerLines.length === 0 ? "" : `${innerLines.join(eol)}${eol}`;

  if (startLine !== null && endLine !== null) {
    if (endLine.start < startLine.start) {
      return { ok: false, reason: `${BLOCK_END_MARKER} appears before ${BLOCK_START_MARKER}` };
    }
    return {
      ok: true,
      text: `${text.slice(0, startLine.nextStart)}${body}${text.slice(endLine.start)}`,
    };
  }

  if (fence !== null) {
    return { ok: false, reason: "unclosed fenced code block" };
  }
  if (text === "" || text === "\uFEFF") {
    return { ok: true, text: `${text}${BLOCK_START_MARKER}${eol}${body}${BLOCK_END_MARKER}` };
  }
  const hasTrailing = text.endsWith("\n");
  const lead = hasTrailing ? eol : `${eol}${eol}`;
  const trail = hasTrailing ? eol : "";
  return {
    ok: true,
    text: `${text}${lead}${BLOCK_START_MARKER}${eol}${body}${BLOCK_END_MARKER}${trail}`,
  };
}

function formatPitfallRef(
  nodeId: string,
  notesByNode: ReadonlyMap<string, readonly string[]> | undefined,
): string {
  const first = notesByNode?.get(nodeId)?.[0];
  if (first === undefined) return nodeId;
  return `[[${first.replace(/\.md$/, "")}|${nodeId}]]`;
}

/** Deterministic Markdown lines rendered between the lubu markers for a note's nodes. */
export function renderNoteBlock(
  nodes: readonly NodeBlockData[],
  notesByNode?: ReadonlyMap<string, readonly string[]>,
): string[] {
  const lines = ["> Gerado pelo lubu. Regerar com `lubu vault export --notes`."];
  for (const node of nodes) {
    lines.push("", `### ${node.nodeName} (\`${node.nodeId}\`)`, "");
    if (node.estimate === null) {
      lines.push("- **Estimativa:** sem estimativa");
    } else {
      const value = Math.round(node.estimate.value);
      const rating =
        node.estimate.uncertainty === null
          ? String(value)
          : `${value} ± ${Math.round(node.estimate.uncertainty)}`;
      const noun = node.estimate.evidenceCount === 1 ? "problema" : "problemas";
      const day = node.estimate.computedAt.slice(0, 10);
      lines.push(`- **Estimativa:** ${rating} (${node.estimate.evidenceCount} ${noun}, em ${day})`);
    }

    if (node.totalSolved === 0) {
      lines.push("- **Problemas resolvidos:** nenhum");
    } else {
      const header =
        node.problems.length < node.totalSolved
          ? `${node.problems.length} de ${node.totalSolved}`
          : String(node.totalSolved);
      lines.push(`- **Problemas resolvidos (${header}):**`);
      for (const problem of node.problems) {
        const cleanName =
          problem.name === null ? null : problem.name.replace(/[\r\n]+/g, " ").trim();
        const label = cleanName ? `\`${problem.id}\` — ${cleanName}` : `\`${problem.id}\``;
        const day = problem.solvedAt.slice(0, 10);
        const link =
          problem.analysisPath === null
            ? ""
            : ` · [[${problem.analysisPath.replace(/\.md$/, "")}|análise]]`;
        lines.push(`  - ${label} (${day})${link}`);
      }
    }

    if (node.pitfalls.length === 0) {
      lines.push("- **Armadilhas:** nenhuma");
    } else {
      lines.push("- **Armadilhas:**");
      for (const pitfall of node.pitfalls) {
        lines.push(`  - ${formatPitfallRef(pitfall.nodeId, notesByNode)} (${pitfall.count})`);
      }
    }
  }
  return lines;
}

/** Atomically updates an existing owner note inside the vault, never touching unchanged bytes. */
export function writeOwnerNote(
  vault: string,
  relPath: string,
  content: string,
  diskFile?: string,
): "changed" | "unchanged" {
  const vaultStat = statSync(vault, { throwIfNoEntry: false });
  if (vaultStat === undefined) throw new Error(`notes folder not found: ${vault}`);
  if (!vaultStat.isDirectory()) throw new Error(`notes folder is not a folder: ${vault}`);
  const vaultReal = realpathSync(vault);

  if (relPath === "" || relPath.includes("\0") || relPath.includes("\\") || isAbsolute(relPath)) {
    throw new Error(`refusing unsafe vault path: ${relPath}`);
  }
  const parts = relPath.split("/").map((part) => part.normalize("NFC"));
  if (
    parts.some((part) => part === "" || part === "." || part === ".." || part.startsWith(".")) ||
    !relPath.endsWith(".md") ||
    (parts.length >= 2 && LUBU_TOP_FOLDERS.has(parts[0] as string))
  ) {
    throw new Error(`refusing unsafe owner note path: ${relPath}`);
  }

  const target = diskFile ?? join(vaultReal, ...parts);
  const entry = lstatSync(target, { throwIfNoEntry: false });
  if (entry === undefined || entry.isSymbolicLink() || !entry.isFile()) {
    throw new Error(`refusing missing or non-regular owner note: ${relPath}`);
  }
  const resolved = realpathSync(target);
  if (!resolved.startsWith(`${vaultReal}${sep}`)) {
    throw new Error(`refusing owner note outside vault: ${relPath}`);
  }

  const nextBytes = Buffer.from(content, "utf8");
  if (readFileSync(resolved).equals(nextBytes)) return "unchanged";

  const mode = entry.mode & 0o777;
  const dir = dirname(resolved);
  const temporary = join(dir, `.${basename(resolved)}.${process.pid}.tmp`);
  try {
    writeFileSync(temporary, nextBytes);
    chmodSync(temporary, mode);
    renameSync(temporary, resolved);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return "changed";
}

function timestampOf(date: string): number {
  const ms = Date.parse(date);
  return Number.isNaN(ms) ? -Infinity : ms;
}

function compareDateDesc(a: string, b: string): number {
  const ta = timestampOf(a);
  const tb = timestampOf(b);
  return ta === tb ? 0 : tb - ta;
}

/** Loads latest skill estimate, solved problems and attempt pitfalls for each requested node. */
export async function loadNoteBlockData(
  options: LoadNoteBlockDataOptions,
): Promise<Map<string, NodeBlockData>> {
  const { db, vault, taxonomy, nodeIds, problemLimit } = options;
  const wanted = new Set(nodeIds);
  const result = new Map<string, NodeBlockData>();
  if (wanted.size === 0) return result;

  const estimateRows = await db
    .selectFrom("skill_estimate")
    .select(["node_id", "value", "uncertainty", "evidence_count", "computed_at"])
    .orderBy("computed_at", "desc")
    .orderBy("id", "desc")
    .execute();
  const latestEstimate = new Map<string, NodeSkillSnapshot>();
  for (const row of estimateRows) {
    if (!wanted.has(row.node_id) || latestEstimate.has(row.node_id)) continue;
    latestEstimate.set(row.node_id, {
      value: row.value,
      uncertainty: row.uncertainty,
      evidenceCount: row.evidence_count,
      computedAt: row.computed_at,
    });
  }

  const acRows = await db
    .selectFrom("attempt")
    .innerJoin("problem", "problem.id", "attempt.problem_id")
    .select([
      "problem.id",
      "problem.site",
      "problem.code",
      "problem.name",
      "attempt.submitted_at",
      "attempt.created_at",
    ])
    .where("attempt.verdict", "=", "AC")
    .execute();

  const solvedById = new Map<string, NodeSolvedProblem>();
  for (const row of acRows) {
    const solvedAt = row.submitted_at ?? row.created_at;
    const prev = solvedById.get(row.id);
    if (prev === undefined || compareDateDesc(solvedAt, prev.solvedAt) < 0) {
      const rel = analysisPath(row.site, row.code);
      const hasAnalysis = statSync(join(vault, rel), { throwIfNoEntry: false })?.isFile() === true;
      solvedById.set(row.id, {
        id: row.id,
        site: row.site,
        code: row.code,
        name: row.name,
        solvedAt,
        analysisPath: hasAnalysis ? rel : null,
      });
    }
  }

  const problemsByNode = new Map<string, NodeSolvedProblem[]>();
  const pitfallsByProblem = new Map<string, Map<string, number>>();

  if (solvedById.size > 0) {
    const labelRows = await db
      .selectFrom("problem_label")
      .select(["problem_id", "node_id", "role", "confidence", "source", "agent_run_id"])
      .execute();
    const effective = effectiveLabels(
      labelRows
        .filter((l) => solvedById.has(l.problem_id))
        .map((l) => ({
          problemId: l.problem_id,
          nodeId: l.node_id,
          role: l.role,
          confidence: l.confidence,
          source: l.source,
          agentRunId: l.agent_run_id,
        })),
      taxonomy,
    );
    for (const [problemId, labels] of effective) {
      const problem = solvedById.get(problemId) as NodeSolvedProblem;
      for (const label of labels) {
        if (!wanted.has(label.nodeId)) continue;
        const list = problemsByNode.get(label.nodeId);
        if (list === undefined) problemsByNode.set(label.nodeId, [problem]);
        else list.push(problem);
      }
    }

    const evalRows = await db
      .selectFrom("evaluation")
      .innerJoin("attempt", "attempt.id", "evaluation.attempt_id")
      .select(["attempt.problem_id", "evaluation.attempt_id", "evaluation.result_json"])
      .where("evaluation.schema_id", "=", EVAL_SCHEMA_ID)
      .orderBy("evaluation.created_at", "desc")
      .orderBy("evaluation.id", "desc")
      .execute();
    const seenAttempts = new Set<number>();
    for (const row of evalRows) {
      if (!solvedById.has(row.problem_id) || seenAttempts.has(row.attempt_id)) continue;
      seenAttempts.add(row.attempt_id);
      const parsedNodes = parsePitfallNodes(row.result_json);
      if (parsedNodes === null) continue;
      let counts = pitfallsByProblem.get(row.problem_id);
      for (const pitId of parsedNodes) {
        if (taxonomy.nodes.get(pitId)?.dimension !== "pitfall") continue;
        if (counts === undefined) {
          counts = new Map<string, number>();
          pitfallsByProblem.set(row.problem_id, counts);
        }
        counts.set(pitId, (counts.get(pitId) ?? 0) + 1);
      }
    }
  }

  for (const nodeId of wanted) {
    const node = taxonomy.nodes.get(nodeId);
    if (node === undefined) continue;
    const allSolved = (problemsByNode.get(nodeId) ?? []).sort(
      (a, b) => compareDateDesc(a.solvedAt, b.solvedAt) || compareCodeUnits(a.id, b.id),
    );
    const pitCounts = new Map<string, number>();
    for (const problem of allSolved) {
      const counts = pitfallsByProblem.get(problem.id);
      if (counts === undefined) continue;
      for (const [pitId, count] of counts) {
        pitCounts.set(pitId, (pitCounts.get(pitId) ?? 0) + count);
      }
    }
    const pitfalls: NodePitfallCount[] = [...pitCounts.entries()]
      .map(([id, count]) => ({ nodeId: id, count }))
      .sort((a, b) => b.count - a.count || compareCodeUnits(a.nodeId, b.nodeId));
    result.set(nodeId, {
      nodeId,
      nodeName: node.name,
      estimate: latestEstimate.get(nodeId) ?? null,
      problems: allSolved.slice(0, problemLimit),
      totalSolved: allSolved.length,
      pitfalls,
    });
  }
  return result;
}

function resolveNoteNodeIds(text: string, taxonomy: Taxonomy): string[] {
  const result = lubuIds(text);
  if (result.kind !== "ids") return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of result.ids) {
    const node = taxonomy.nodes.get(id);
    if (node === undefined) continue;
    const target = node.deprecated ? node.replacedBy : id;
    if (target === null || seen.has(target)) continue;
    seen.add(target);
    ids.push(target);
  }
  return ids;
}

/** Updates (or previews) the generated block in every vault note with `lubu:`. */
export async function exportNoteBlocks(
  options: ExportNoteBlocksOptions,
): Promise<ExportNoteBlocksResult> {
  const { db, vault, taxonomy } = options;
  const stat = statSync(vault, { throwIfNoEntry: false });
  if (stat === undefined) throw new Error(`notes folder not found: ${vault}`);
  if (!stat.isDirectory()) throw new Error(`notes folder is not a folder: ${vault}`);

  const files = walkVault(vault).map((entry) => ({
    path: entry.path,
    file: entry.file,
    text: readFileSync(entry.file, "utf8"),
  }));
  const index = indexNotes(files, taxonomy);

  const linkedFiles: { path: string; file: string; text: string; nodeIds: string[] }[] = [];
  const allNodeIds = new Set<string>();
  for (const file of files) {
    const nodeIds = resolveNoteNodeIds(file.text, taxonomy);
    if (nodeIds.length === 0) continue;
    linkedFiles.push({ ...file, nodeIds });
    for (const id of nodeIds) allNodeIds.add(id);
  }

  const problemLimit = options.problemLimit ?? DEFAULT_NOTES_BLOCK_PROBLEMS;
  const dataByNode = await loadNoteBlockData({
    db,
    vault,
    taxonomy,
    nodeIds: [...allNodeIds],
    problemLimit,
  });

  const items: NoteBlockItem[] = [];
  const refused: RefusedNote[] = [];
  for (const file of linkedFiles) {
    const noteNodes = file.nodeIds.map((id) => dataByNode.get(id) as NodeBlockData);
    const innerLines = renderNoteBlock(noteNodes, index.byNode);
    const spliced = spliceLubuBlock(file.text, innerLines);
    if (!spliced.ok) {
      refused.push({ path: file.path, reason: spliced.reason });
      continue;
    }
    if (options.dryRun === true) {
      const unchanged = Buffer.from(file.text, "utf8").equals(Buffer.from(spliced.text, "utf8"));
      items.push({ path: file.path, status: unchanged ? "unchanged" : "changed" });
    } else {
      const status = writeOwnerNote(vault, file.path, spliced.text, file.file);
      items.push({ path: file.path, status });
    }
  }

  return { items, refused, warnings: index.warnings };
}
