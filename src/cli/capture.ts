import type { RawDetails } from "../ingest/capture-input.ts";
import type { Output, ProgramDeps } from "./program.ts";

// `lubu submit`, `lubu contest` and `lubu log` (ADR-T06-1). No network and no
// agent on this path.

export interface SubmitOptions extends RawDetails {
  problem?: string;
  path?: string;
}

export function submitCommand(
  io: Output,
  deps: ProgramDeps,
  file: string,
  verdict: string,
  options: SubmitOptions,
): Promise<void> {
  void io;
  void deps;
  throw new Error(`todo ${file} ${verdict} ${options.problem ?? ""}`);
}

export interface ContestStartOptions {
  virtual?: boolean;
  site?: string;
}

export function contestStartCommand(
  io: Output,
  deps: ProgramDeps,
  contest: string,
  options: ContestStartOptions,
): Promise<void> {
  void io;
  void deps;
  throw new Error(`todo ${contest} ${options.site ?? ""}`);
}

export function contestStopCommand(io: Output, deps: ProgramDeps): Promise<void> {
  void io;
  void deps;
  throw new Error("todo");
}

export interface LogOptions {
  limit: number;
  problem?: string;
}

export function logCommand(io: Output, deps: ProgramDeps, options: LogOptions): Promise<void> {
  void io;
  void deps;
  throw new Error(`todo ${options.limit}`);
}
