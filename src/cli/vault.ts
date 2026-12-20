import { mkdirSync } from "node:fs";
import type { Command } from "commander";
import { exportAllAnalyses } from "../notes/analyses.ts";
import { formatNotesWarning } from "../notes/vault.ts";
import { loadUserConfig } from "../store/config.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { requireNotesDir } from "./notes.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu vault` commands: regenerating notes owned by lubu (ADR-T26-1).

export interface VaultExportOptions {
  analyses?: boolean;
  proposals?: boolean;
  problem?: string;
  dryRun?: boolean;
}

/** `lubu vault export --analyses [--problem <id>] [--dry-run]`. */
export async function vaultExportCommand(
  io: Output,
  deps: ProgramDeps,
  options: VaultExportOptions,
): Promise<void> {
  if (options.analyses !== true) {
    throw new Error("specify --analyses to choose what to export");
  }
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  const vault = requireNotesDir(loadUserConfig(dataDir), deps.env, dataDir);
  const taxonomy = loadTaxonomy();
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const result = await exportAllAnalyses({
      db,
      vault,
      taxonomy,
      ...(options.problem === undefined ? {} : { problemId: options.problem }),
      dryRun: options.dryRun === true,
    });
    for (const warning of result.warnings) io.err(`${formatNotesWarning(warning)}\n`);
    if (result.items.length === 0) {
      io.out(
        options.problem === undefined
          ? "no evaluations to export\n"
          : `no evaluations for ${options.problem}\n`,
      );
      return;
    }
    let created = 0;
    let changed = 0;
    let unchanged = 0;
    const lines: string[] = [];
    for (const item of result.items) {
      lines.push(`${item.status}  ${item.path}`);
      if (item.status === "created") created++;
      else if (item.status === "changed") changed++;
      else unchanged++;
    }
    lines.push(
      options.dryRun === true
        ? `dry run: ${created} would create, ${changed} would change, ${unchanged} unchanged`
        : `analyses: ${created} created, ${changed} changed, ${unchanged} unchanged`,
    );
    io.out(`${lines.join("\n")}\n`);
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
    .option("--proposals", "regenerate Propostas/<YYYY-MM-DD>.md notes from stored plan items")
    .option("--problem <id>", "export only this problem (follows aliases, with --analyses)")
    .option("--dry-run", "show what would be created, changed or left unchanged without writing")
    .action(async (options: VaultExportOptions, command: Command) => {
      try {
        await vaultExportCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
}
