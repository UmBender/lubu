import { mkdirSync } from "node:fs";
import type { Command } from "commander";
import { exportAllAnalyses, type ExportAnalysisItem } from "../notes/analyses.ts";
import { exportNoteBlocks, type NoteBlockItem } from "../notes/block.ts";
import { formatNotesWarning, type NotesWarning } from "../notes/vault.ts";
import { loadUserConfig, resolveNotesBlockConfig } from "../store/config.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { requireNotesDir } from "./notes.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu vault` commands: regenerating notes owned by lubu (ADR-T26-1, ADR-T28-1).

export interface VaultExportOptions {
  analyses?: boolean;
  notes?: boolean;
  problem?: string;
  dryRun?: boolean;
}

function printAnalysesResult(
  io: Output,
  items: readonly ExportAnalysisItem[],
  problem: string | undefined,
  dryRun: boolean,
): void {
  if (items.length === 0) {
    io.out(
      problem === undefined ? "no evaluations to export\n" : `no evaluations for ${problem}\n`,
    );
    return;
  }
  let created = 0;
  let changed = 0;
  let unchanged = 0;
  const lines: string[] = [];
  for (const item of items) {
    lines.push(`${item.status}  ${item.path}`);
    if (item.status === "created") created++;
    else if (item.status === "changed") changed++;
    else unchanged++;
  }
  lines.push(
    dryRun
      ? `dry run: ${created} would create, ${changed} would change, ${unchanged} unchanged`
      : `analyses: ${created} created, ${changed} changed, ${unchanged} unchanged`,
  );
  io.out(`${lines.join("\n")}\n`);
}

function printNotesResult(
  io: Output,
  items: readonly NoteBlockItem[],
  refusedCount: number,
  dryRun: boolean,
): void {
  if (items.length === 0) {
    if (refusedCount === 0) io.out("no linked notes to update\n");
    return;
  }
  let changed = 0;
  let unchanged = 0;
  const lines: string[] = [];
  for (const item of items) {
    lines.push(`${item.status}  ${item.path}`);
    if (item.status === "changed") changed++;
    else unchanged++;
  }
  lines.push(
    dryRun
      ? `dry run: ${changed} would change, ${unchanged} unchanged`
      : `notes: ${changed} changed, ${unchanged} unchanged`,
  );
  io.out(`${lines.join("\n")}\n`);
}

/** `lubu vault export [--analyses [--problem <id>]] [--notes] [--dry-run]`. */
export async function vaultExportCommand(
  io: Output,
  deps: ProgramDeps,
  options: VaultExportOptions,
): Promise<void> {
  const doAnalyses = options.analyses === true;
  const doNotes = options.notes === true;
  if (!doAnalyses && !doNotes) {
    throw new Error("specify --analyses or --notes to choose what to export");
  }
  if (options.problem !== undefined && !doAnalyses) {
    throw new Error("--problem can only be used with --analyses");
  }
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  const config = loadUserConfig(dataDir);
  const vault = requireNotesDir(config, deps.env, dataDir);
  const taxonomy = loadTaxonomy();
  const dryRun = options.dryRun === true;
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const seenWarnings = new Set<string>();
    const emitWarnings = (warnings: readonly NotesWarning[]) => {
      for (const warning of warnings) {
        const line = formatNotesWarning(warning);
        if (seenWarnings.has(line)) continue;
        seenWarnings.add(line);
        io.err(`${line}\n`);
      }
    };
    if (doAnalyses) {
      const result = await exportAllAnalyses({
        db,
        vault,
        taxonomy,
        ...(options.problem === undefined ? {} : { problemId: options.problem }),
        dryRun,
      });
      emitWarnings(result.warnings);
      printAnalysesResult(io, result.items, options.problem, dryRun);
    }
    if (doNotes) {
      const result = await exportNoteBlocks({
        db,
        vault,
        taxonomy,
        problemLimit: resolveNotesBlockConfig(config).problems,
        dryRun,
      });
      emitWarnings(result.warnings);
      printNotesResult(io, result.items, result.refused.length, dryRun);
      if (result.refused.length > 0) {
        for (const r of result.refused) {
          io.err(`refused: ${r.path}: ${r.reason}\n`);
        }
        const noun = result.refused.length === 1 ? "note" : "notes";
        throw new Error(
          `refused ${result.refused.length} ${noun}: ${result.refused.map((r) => r.path).join(", ")}`,
        );
      }
    }
  } finally {
    await db.destroy();
  }
}

/** Registers `lubu vault` and its subcommands. */
export function registerVaultCommands(program: Command, io: Output, deps: ProgramDeps): void {
  const vault = program
    .command("vault")
    .description("manage generated notes in the Obsidian vault");
  vault
    .command("export")
    .description("regenerate lubu-owned notes in the vault from the database")
    .option("--analyses", "regenerate Análises/<site>/<code>.md notes from stored evaluations")
    .option("--notes", "update the <!-- lubu:start --> block in vault notes with lubu:")
    .option("--problem <id>", "export only this problem (follows aliases)")
    .option("--dry-run", "show what would be created, changed or left unchanged without writing")
    .action(async (options: VaultExportOptions, command: Command) => {
      try {
        await vaultExportCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
}
