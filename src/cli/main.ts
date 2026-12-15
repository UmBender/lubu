import { createServer } from "node:http";
import { createInterface } from "node:readline/promises";
import { CommanderError } from "commander";
import { systemClock } from "../core/clock.ts";
import { seededRng, systemSeed } from "../core/rng.ts";
import { programBench } from "../agents/eval/programs.ts";
import { localVerifier, type VerifierOptions } from "../agents/eval/verify.ts";
import { agyRunner, claudeRunner } from "../agents/runner.ts";
import { fetchGet, realSleep } from "../judges/fetch.ts";
import type { CompanionListener } from "./listen.ts";
import { buildProgram } from "./program.ts";

/** Local-only HTTP server for Competitive Companion (ADR-T18-1). */
const httpListenCompanion: CompanionListener = (port, onBody) =>
  new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      if (req.method !== "POST") {
        res.writeHead(405).end();
        return;
      }
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const reply = onBody(Buffer.concat(chunks).toString("utf8"));
        res.writeHead(reply.status).end();
        if (reply.stop) server.close();
      });
    });
    const stop = () => server.close();
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    server.once("error", reject);
    server.once("close", () => {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      resolve();
    });
    server.listen(port, "127.0.0.1");
  });

/** One question at the terminal; Ctrl-C or Ctrl-D cancels the command. */
async function askTerminal(question: string): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new AbortController();
  lines.once("close", () => closed.abort());
  try {
    return await lines.question(question, { signal: closed.signal });
  } catch (error) {
    throw new Error("cancelled", { cause: error });
  } finally {
    lines.close();
  }
}

// A reader that closes the pipe early (`| head`) is not an error: the rest of
// the output is dropped and the command still finishes its work. Any other
// write error stays fatal.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") throw error;
});

/** The compiler and the sandbox of `lubu eval` (ADR-T07b-1). */
const toolchain: VerifierOptions = {
  cxx: process.env["LUBU_CXX_BIN"] ?? "g++",
  bwrap: process.env["LUBU_BWRAP_BIN"] ?? "bwrap",
  path: process.env["PATH"] ?? "",
  clock: systemClock,
};

// Entry point of the `lubu` command (bin/lubu.js). Real time, randomness and
// I/O are wired here and handed down; the rest of src/ never reaches for them.
const program = buildProgram(
  {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  },
  {
    clock: systemClock,
    env: process.env,
    cwd: process.cwd(),
    judgeGet: fetchGet,
    sleep: realSleep,
    runner: agyRunner({ command: process.env["LUBU_AGY_BIN"] ?? "agy", env: process.env }),
    claudeRunner: claudeRunner({
      command: process.env["LUBU_CLAUDE_BIN"] ?? "claude",
      env: process.env,
    }),
    verifier: localVerifier(toolchain),
    stress: { bench: programBench(toolchain), rng: seededRng(systemSeed()) },
    listenCompanion: httpListenCompanion,
    ...(process.stdin.isTTY ? { ask: askTerminal } : {}),
  },
);

try {
  await program.parseAsync(process.argv);
} catch (error) {
  if (error instanceof CommanderError) process.exitCode = error.exitCode;
  else throw error;
}
