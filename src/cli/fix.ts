import { mkdirSync } from "node:fs";
import { Option, type Command } from "commander";
import { SITE_IDS } from "../ingest/sites.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { LOOKUP_METHODS, type LookupMethod } from "../store/schema.ts";
import type { Output, ProgramDeps } from "./program.ts";

export interface FixListOptions {
  site?: string;
  method?: LookupMethod;
}

/** `lubu fix list`: the provisional problems waiting for an identity. */
export async function fixListCommand(
  _io: Output,
  deps: ProgramDeps,
  _options: FixListOptions,
): Promise<void> {
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    throw new Error("todo");
  } finally {
    await db.destroy();
  }
}

/** The `fix` group; the next subcommands of the repair tools register here. */
export function registerFixCommands(program: Command, io: Output, deps: ProgramDeps): void {
  const fix = program
    .command("fix")
    .description("repair what the import could not tell: provisional problems");
  fix
    .command("list")
    .description("list the provisional problems still waiting for an identity")
    .addOption(new Option("--site <site>", "only the problems of this site").choices(SITE_IDS))
    .addOption(
      new Option("--method <method>", "only the problems found by this method").choices(
        LOOKUP_METHODS,
      ),
    )
    .action(async (options: FixListOptions, command: Command) => {
      try {
        await fixListCommand(io, deps, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
}
