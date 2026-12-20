import { mkdirSync } from "node:fs";
import type { Command } from "commander";
import { exportAllAnalyses } from "../notes/analyses.ts";
import { exportAllProposals } from "../notes/proposals.ts";
import { formatNotesWarning } from "../notes/vault.ts";
import type { WriteVaultResult } from "../notes/write.ts";
import { loadUserConfig } from "../store/config.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { requireNotesDir } from "./notes.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu vault` commands: regenerating notes owned by lubu (ADR-T26-1, ADR-T27-1).

export interface VaultExportOptions {
  analyses?: boolean;
  proposals?: boolean;
  problem?: string;
  dryRun?: boolean;
}

function formatExportSummary(
  label: string,
  items: readonly { path: string; status: WriteVaultResult }[],
  dryRun: boolean,
): string {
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
      : `${label}: ${created} created, ${changed} changed, ${unchanged} unchanged`,
  );
  return `${lines.join("\n")}\n`;
}

/** `lubu vault export [--analyses] [--proposals] [--problem <id>] [--dry-run]`. */
export async function vaultExportCommand(
  io: Output,
  deps: ProgramDeps,
  options: VaultExportOptions,
): Promise<void> {
  const wantAnalyses = options.analyses === true;
  const wantProposals = options.proposals === true;
  if (!wantAnalyses && !wantProposals) {
    throw new Error("specify --analyses or --proposals to choose what to export");
  }
  if (options.problem !== undefined && !wantAnalyses) {
    throw new Error("--problem works with --analyses");
  }
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  const vault = requireNotesDir(loadUserConfig(dataDir), deps.env, dataDir);
  const taxonomy = loadTaxonomy();
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const seenWarnings = new Set<string>();
    const emitWarnings = (warnings: readonly { path: string; message: string }[]) => {
      for (const warning of warnings) {
        const line = formatNotesWarning(warning);
        if (seenWarnings.has(line)) continue;
        seenWarnings.add(line);
        io.err(`${line}\n`);
      }
    };
    const dryRun = options.dryRun === true;
    if (wantAnalyses) {
      const result = await exportAllAnalyses({
        db,
        vault,
        taxonomy,
        ...(options.problem === undefined ? {} : { problemId: options.problem }),
        dryRun,
      });
      emitWarnings(result.warnings);
      io.out(
        result.items.length === 0
          ? options.problem === undefined
            ? "no evaluations to export\n"
            : `no evaluations for ${options.problem}\n`
          : formatExportSummary("analyses", result.items, dryRun),
      );
    }
    if (wantProposals) {
      const result = await exportAllProposals({ db, vault, taxonomy, dryRun });
      emitWarnings(result.warnings);
      io.out(
        result.items.length === 0
          ? "no plan items to export\n"
          : formatExportSummary("proposals", result.items, dryRun),
      );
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
