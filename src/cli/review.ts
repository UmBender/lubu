import { mkdirSync } from "node:fs";
import type { Command } from "commander";
import { pendingInScope, reviewScope } from "../review/pending.ts";
import { renderReview } from "../review/render.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { parseLimit, type Output, type ProgramDeps } from "./program.ts";

export interface ReviewOptions {
  list?: boolean;
  attempt?: number;
  cause?: string;
  note?: string;
}

/** `lubu review [target] [--list | --attempt <id> --cause <c> [--note <t>]]`. */
export async function reviewCommand(
  io: Output,
  deps: ProgramDeps,
  target: string | undefined,
  options: ReviewOptions,
): Promise<void> {
  if (options.list !== true) {
    throw new Error("todo");
  }
  const dataDir = resolveDataDir(deps.env, deps.cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const scope = await reviewScope(db, target);
    io.out(renderReview(scope, scope === null ? [] : await pendingInScope(db, scope)));
  } finally {
    await db.destroy();
  }
}

export function registerReviewCommand(program: Command, io: Output, deps: ProgramDeps): void {
  program
    .command("review")
    .description("list or record failure causes and notes for pending attempts")
    .argument("[target]", "a contest or a problem (default: my latest live or virtual contest)")
    .option("-l, --list", "list the pending attempts without asking or saving")
    .option("--attempt <id>", "record a failure cause for one attempt without asking", parseLimit)
    .option("--cause <cause>", "fixed code, pit-* id, stripped id or unique prefix")
    .option("--note <text>", "optional note saved with --attempt and --cause")
    .action(async (target: string | undefined, options: ReviewOptions, command: Command) => {
      try {
        await reviewCommand(io, deps, target, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
}
