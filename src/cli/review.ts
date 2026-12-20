import { mkdirSync } from "node:fs";
import type { Command } from "commander";
import { resolveCauseInput } from "../review/cause-input.ts";
import { recordCause } from "../review/causes.ts";
import { pendingInScope, reviewScope } from "../review/pending.ts";
import { answerReviewRecall, loadReviewPlanItem, promptReviewRecall } from "../review/recalls.ts";
import { renderReview } from "../review/render.ts";
import { renderSessionSummary, runReviewSession } from "../review/session.ts";
import { FAILURES } from "../skills/outcomes.ts";
import { dataPaths, resolveDataDir } from "../store/data-dir.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { parseLimit, type Output, type ProgramDeps } from "./program.ts";

export interface ReviewOptions {
  list?: boolean;
  attempt?: number;
  cause?: string;
  fix?: string;
  note?: string;
  recall?: number;
  remembered?: boolean;
  forgot?: boolean;
}

/** `lubu review [target] [--list | --attempt <id> --cause|--fix <c> [--note <t>] | --recall <id> [--remembered|--forgot [--note <t>]]]`. */
export async function reviewCommand(
  io: Output,
  deps: ProgramDeps,
  target: string | undefined,
  options: ReviewOptions,
): Promise<void> {
  const hasRecallFlags =
    options.recall !== undefined || options.remembered === true || options.forgot === true;
  const hasAttemptFlags =
    options.attempt !== undefined || options.cause !== undefined || options.fix !== undefined;
  const hasFlagMode = hasAttemptFlags || options.note !== undefined;

  if (hasRecallFlags) {
    if (target !== undefined || options.list === true || hasAttemptFlags) {
      throw new Error("--recall cannot be used with a target, --list, --attempt, --cause or --fix");
    }
    if (options.recall === undefined) {
      throw new Error("--remembered and --forgot require --recall <id>");
    }
    if (options.remembered === true && options.forgot === true) {
      throw new Error("--remembered and --forgot cannot be used together");
    }
    if (options.remembered !== true && options.forgot !== true) {
      if (options.note !== undefined) {
        throw new Error("--note with --recall requires --remembered or --forgot");
      }
      if (deps.ask === undefined) {
        throw new Error(
          "no terminal to ask interactively: pass --remembered or --forgot with --recall",
        );
      }
    }

    const dataDir = resolveDataDir(deps.env, deps.cwd);
    mkdirSync(dataDir, { recursive: true });
    const db = openDatabase(dataPaths(dataDir).db);
    try {
      await migrateToLatest(db);
      const item = await loadReviewPlanItem(db, options.recall);
      const directResult =
        options.remembered === true
          ? ("remembered" as const)
          : options.forgot === true
            ? ("forgot" as const)
            : null;
      const answer =
        directResult !== null
          ? { result: directResult, note: options.note?.trim() || null }
          : await promptReviewRecall({ ask: deps.ask!, out: (t) => io.out(t) }, item);
      if (answer === null) {
        io.out("cancelled\n");
        return;
      }
      const saved = await answerReviewRecall(
        { db, clock: deps.clock },
        { planItemId: item.id, result: answer.result, note: answer.note },
      );
      io.out(`saved recall ${answer.result} for #${item.id} (${saved.problemId})\n`);
      return;
    } finally {
      await db.destroy();
    }
  }

  if (options.list === true && hasFlagMode) {
    throw new Error("--list cannot be used with --attempt, --cause, --fix or --note");
  }
  if (options.cause !== undefined && options.fix !== undefined) {
    throw new Error("--cause and --fix cannot be used together");
  }
  if (hasFlagMode) {
    if (target !== undefined) {
      throw new Error("a target cannot be used with --attempt, --cause, --fix or --note");
    }
    if (
      options.attempt === undefined ||
      (options.cause === undefined && options.fix === undefined)
    ) {
      throw new Error(
        "--attempt, --cause, --fix and --note require --attempt with --cause or --fix",
      );
    }
  }
  const ask = options.list === true || hasFlagMode ? undefined : deps.ask;
  if (!hasFlagMode && options.list !== true && ask === undefined) {
    throw new Error(
      "no terminal to ask interactively: run lubu review --list or pass --attempt <id> --cause <cause>",
    );
  }

  const dataDir = resolveDataDir(deps.env, deps.cwd);
  mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(dataPaths(dataDir).db);
  try {
    await migrateToLatest(db);
    const singleCause = options.cause ?? options.fix;
    if (options.attempt !== undefined && singleCause !== undefined) {
      const role = options.fix !== undefined ? "fix" : "failure";
      const row = await db
        .selectFrom("attempt")
        .select(["id", "verdict"])
        .where("id", "=", options.attempt)
        .executeTakeFirst();
      if (row === undefined) throw new Error(`unknown attempt #${options.attempt}`);
      if (role === "failure" && !FAILURES.has(row.verdict)) {
        throw new Error(`attempt #${options.attempt} is not a failure (${row.verdict})`);
      }
      if (role === "fix" && row.verdict !== "AC") {
        throw new Error(`attempt #${options.attempt} is not an AC (${row.verdict})`);
      }
      const taxonomy = loadTaxonomy();
      const parsed = resolveCauseInput(singleCause, taxonomy);
      if (!parsed.ok) throw new Error(parsed.message);
      const noteRaw = options.note?.trim() ?? "";
      await recordCause(
        { db, taxonomy, clock: deps.clock },
        {
          attemptId: row.id,
          role,
          cause: parsed.id,
          note: noteRaw === "" ? null : noteRaw,
        },
      );
      const prefix = role === "fix" ? "saved fix" : "saved";
      io.out(`${prefix} ${parsed.id} for attempt #${row.id}\n`);
      return;
    }

    const scope = await reviewScope(db, target);
    const pending = scope === null ? [] : await pendingInScope(db, scope);
    if (ask === undefined || pending.length === 0) {
      io.out(renderReview(scope, pending));
    } else {
      const summary = await runReviewSession(
        { db, taxonomy: loadTaxonomy(), clock: deps.clock, ask, out: (t) => io.out(t) },
        pending,
      );
      io.out(renderSessionSummary(summary));
    }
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
    .option(
      "--attempt <id>",
      "record a failure or fix cause for one attempt without asking",
      parseLimit,
    )
    .option("--cause <cause>", "fixed code, pit-* id, stripped id or unique prefix")
    .option("--fix <cause>", "fix cause for an AC attempt without asking")
    .option("--note <text>", "optional note saved with --attempt and --cause or --fix")
    .option("--recall <id>", "answer a pending review plan item", parseLimit)
    .option("--remembered", "record that you remembered the idea (with --recall)")
    .option("--forgot", "record that you forgot the idea (with --recall)")
    .action(async (target: string | undefined, options: ReviewOptions, command: Command) => {
      try {
        await reviewCommand(io, deps, target, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
}
