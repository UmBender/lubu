import { mkdirSync } from "node:fs";
import { computeSkills, type NodeSkill } from "../skills/model.ts";
import {
  compareCodeUnits,
  formatNotesWarning,
  readVault,
  type NotesIndex,
} from "../notes/vault.ts";
import { configPath, loadUserConfig, notesDir, type UserConfig } from "../store/config.ts";
import { dataPaths, resolveDataDir, type Env } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { LEVELS, type Dimension, type Taxonomy, type TaxonomyNode } from "../taxonomy/types.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu notes` and the vault notes shown by skills and plan (ADR-T25-1).

export interface NotesOptions {
  missing?: boolean;
  dimension: Dimension;
  minEvidence: number;
}

const r = (x: number) => String(Math.round(x));
const indentOf = (node: TaxonomyNode) =>
  "  ".repeat(node.level === null ? 0 : LEVELS.indexOf(node.level));

export function printNotesWarnings(io: Output, index: NotesIndex): void {
  for (const warning of index.warnings) io.err(`${formatNotesWarning(warning)}\n`);
}

/** The configured vault folder, or throws with instructions on how to set `notes:`. */
export function requireNotesDir(config: UserConfig, env: Env, dataDir: string): string {
  const dir = notesDir(config, env, dataDir);
  if (dir === null) {
    throw new Error(
      `notes folder not configured: add "notes: <folder>" to ${configPath(dataDir)} (for example notes: ~/notes)`,
    );
  }
  return dir;
}

function renderNotesList(
  dir: string,
  index: NotesIndex,
  taxonomy: Taxonomy,
  dimension: Dimension,
): string {
  const lines = [`notes ${dir} · ${index.linked} linked ${index.linked === 1 ? "note" : "notes"}`];
  for (const node of taxonomy.nodes.values()) {
    const notes = index.byNode.get(node.id);
    if (node.dimension !== dimension || notes === undefined) continue;
    lines.push(`${indentOf(node)}${node.id}  ${notes.join(" · ")}`);
  }
  if (lines.length === 1) {
    lines.push(`no ${dimension} node has a note: add lubu: [<id>] to the frontmatter of a note`);
  }
  return `${lines.join("\n")}\n`;
}

/** Nodes with evidence and no note, from the lowest estimate (ties by id). */
function renderMissing(
  nodes: readonly NodeSkill[],
  index: NotesIndex,
  taxonomy: Taxonomy,
  options: NotesOptions,
): string {
  const skillOf = new Map(nodes.map((n) => [n.nodeId, n]));
  const rows: { node: TaxonomyNode; skill: NodeSkill }[] = [];
  for (const node of taxonomy.nodes.values()) {
    if (node.dimension !== options.dimension || index.byNode.has(node.id)) continue;
    const skill = skillOf.get(node.id);
    if (skill === undefined || skill.evidence < options.minEvidence) continue;
    rows.push({ node, skill });
  }
  if (rows.length === 0) return `every ${options.dimension} node with evidence has a note\n`;
  rows.sort((a, b) => a.skill.value - b.skill.value || compareCodeUnits(a.node.id, b.node.id));
  const lines = [
    `nodes with evidence and no note (${options.dimension}, min evidence ${options.minEvidence}): ${rows.length}`,
    ...rows.map(
      ({ node, skill }) =>
        `${node.id}  ${r(skill.value)} ± ${r(skill.uncertainty)}  (${skill.evidence})  ${node.name}`,
    ),
  ];
  return `${lines.join("\n")}\n`;
}

/** `lubu notes`: node → notes, or the nodes with evidence and no note. */
export async function notesCommand(
  io: Output,
  deps: ProgramDeps,
  options: NotesOptions,
): Promise<void> {
  if (options.missing === true && options.dimension === "pitfall") {
    throw new Error("--missing works with --dimension subject or idea");
  }
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  const dir = requireNotesDir(loadUserConfig(dataDir), deps.env, dataDir);
  const taxonomy = loadTaxonomy();
  const index = readVault(dir, taxonomy);
  printNotesWarnings(io, index);
  if (options.missing !== true) {
    io.out(renderNotesList(dir, index, taxonomy, options.dimension));
    return;
  }
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    // Live, as `lubu skills --dry-run`: never a snapshot.
    const report = await computeSkills({ db, taxonomy, clock: deps.clock, dryRun: true });
    io.out(renderMissing(report.nodes, index, taxonomy, options));
  } finally {
    await db.destroy();
  }
}

/**
 * The notes of each node for skills and plan, or undefined when `notes` is
 * not set. A vault that cannot be read is a warning, never an error.
 */
export function notesForReport(
  io: Output,
  deps: ProgramDeps,
  config: UserConfig,
  dataDir: string,
  taxonomy: Taxonomy,
): ReadonlyMap<string, readonly string[]> | undefined {
  try {
    const dir = notesDir(config, deps.env, dataDir);
    if (dir === null) return undefined;
    const index = readVault(dir, taxonomy);
    printNotesWarnings(io, index);
    return index.byNode;
  } catch (error) {
    io.err(`warning: ${(error as Error).message}\n`);
    return undefined;
  }
}
