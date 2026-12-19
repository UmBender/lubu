import { handleCompanionRequest } from "../ingest/companion.ts";
import { compPath } from "./commit.ts";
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
  question?: boolean;
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_LISTEN_PORT;
  if (!/^\d+$/.test(raw)) throw new Error(`--port ${raw}: must be an integer between 1 and 65535`);
  const port = Number(raw);
  if (port < 1 || port > 65535) {
    throw new Error(`--port ${raw}: must be an integer between 1 and 65535`);
  }
  return port;
}

/** Starts the local Competitive Companion listener and saves incoming samples. */
export async function listenCommand(
  io: Output,
  deps: ProgramDeps,
  options: ListenOptions,
): Promise<void> {
  const port = parsePort(options.port);
  if (deps.listenCompanion === undefined) {
    throw new Error("no local HTTP listener configured");
  }
  const repo = compPath(deps.env, deps.cwd, options.path);
  io.out(`listening on http://127.0.0.1:${port} -> ${repo}\n`);
  const batches = new Map<string, number>();

  await deps.listenCompanion(port, (body) => {
    const result = handleCompanionRequest(repo, body, { question: options.question === true });
    if (!result.ok) {
      io.err(`ignored: ${result.error}\n`);
      return { status: result.status, stop: false };
    }
    const { saved } = result;
    const note = [
      saved.writeupCreated ? " + writeup.md" : "",
      saved.readmeCreated ? " + README.md" : "",
      saved.sketchCreated ? " + sketch.draw" : "",
    ].join("");
    io.out(
      `saved ${saved.unit}/samples/${saved.problem} (${saved.sampleCount} sample(s))${note}\n`,
    );
    if (options.once !== true) return { status: 200, stop: false };
    if (saved.batch === undefined) return { status: 200, stop: true };
    const seen = (batches.get(saved.batch.id) ?? 0) + 1;
    batches.set(saved.batch.id, seen);
    return { status: 200, stop: seen >= saved.batch.size };
  });
}
