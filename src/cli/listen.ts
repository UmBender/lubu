import type { Output, ProgramDeps } from "./program.ts";

// `lubu listen`: local Competitive Companion receiver (ADR-T18-1).

export const DEFAULT_LISTEN_PORT = 10043;

export interface CompanionReply {
  status: number;
  stop: boolean;
}

/** Runs the local HTTP listener; real `node:http` in main.ts, fake in tests. */
export type CompanionListener = (
  port: number,
  onBody: (body: string) => CompanionReply,
) => Promise<void>;

export interface ListenOptions {
  port?: string;
  path?: string;
  once?: boolean;
}

export async function listenCommand(
  _io: Output,
  _deps: ProgramDeps,
  _options: ListenOptions,
): Promise<void> {
  throw new Error("todo");
}
