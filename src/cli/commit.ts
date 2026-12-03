import type { Env } from "../store/data-dir.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu commit`: standard commits for the new solutions of ~/comp
// (docs/tasks/T11 Commiter do comp.md).

export interface CommitOptions {
  path?: string;
  site?: string;
  name?: string;
  list?: string;
  contest?: string;
  virtual?: boolean;
  except?: string[];
  problem?: string[];
  link?: string;
  date?: string;
  dryRun?: boolean;
  yes?: boolean;
}

/** The comp repository: `--path`, resolved from `cwd`, else `~/comp`. */
export function compPath(_env: Env, _cwd: string, _path: string | undefined): string {
  throw new Error("todo");
}

/** Asks for what is missing, confirms and commits one unit at a time. */
export async function commitCommand(
  _io: Output,
  _deps: ProgramDeps,
  _folders: readonly string[],
  _options: CommitOptions,
): Promise<void> {
  throw new Error("todo");
}
