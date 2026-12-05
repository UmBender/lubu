import type { Command } from "commander";
import type { Output } from "./program.ts";

/** One workflow guide shown in `lubu help` and printable via `lubu help <id>`. */
export interface HelpGuide {
  readonly id: string;
  readonly summary: string;
  /** Standalone guide body, or null when the guide lives on the matching command's help. */
  readonly body: string | null;
}

/** Attaches examples and workflow notes to the root program and its commands. */
export function attachCommandHelp(_program: Command): void {
  throw new Error("todo");
}

/** Replaces the default `help` subcommand with one that knows both commands and guides. */
export function registerHelpCommand(_program: Command, _io: Output): void {
  throw new Error("todo");
}
