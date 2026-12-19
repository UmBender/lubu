import type { Command } from "commander";
import type { Output, ProgramDeps } from "./program.ts";

export interface ReviewOptions {
  list?: boolean;
}

/** `lubu review [target] --list`: what is left to review. */
export function reviewCommand(
  _io: Output,
  _deps: ProgramDeps,
  _target: string | undefined,
  _options: ReviewOptions,
): Promise<void> {
  throw new Error("todo");
}

export function registerReviewCommand(program: Command, io: Output, deps: ProgramDeps): void {
  program
    .command("review")
    .description("list what is left to review in my last contest, a contest or a problem")
    .argument("[target]", "a contest or a problem (default: my latest live or virtual contest)")
    .option("-l, --list", "list the pending attempts without asking or saving")
    .action(async (target: string | undefined, options: ReviewOptions, command: Command) => {
      try {
        await reviewCommand(io, deps, target, options);
      } catch (error) {
        command.error((error as Error).message);
      }
    });
}
