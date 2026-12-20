import type { Command } from "commander";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu vault` commands: regenerating notes owned by lubu (ADR-T26-1).

export interface VaultExportOptions {
  analyses?: boolean;
  problem?: string;
  dryRun?: boolean;
}

/** `lubu vault export --analyses [--problem <id>] [--dry-run]`. */
export function vaultExportCommand(
  _io: Output,
  _deps: ProgramDeps,
  _options: VaultExportOptions,
): Promise<void> {
  throw new Error("todo");
}

/** Registers `lubu vault` and its subcommands. */
export function registerVaultCommands(program: Command, io: Output, deps: ProgramDeps): void {
  const vault = program.command("vault").description("manage generated notes in the Obsidian vault");
  vault
    .command("export")
    .description("regenerate lubu-owned notes in the vault from the database")
    .option("--analyses", "regenerate Análises/<site>/<code>.md notes from stored evaluations")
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
