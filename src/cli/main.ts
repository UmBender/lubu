import { createInterface } from "node:readline/promises";
import { CommanderError } from "commander";
import { systemClock } from "../core/clock.ts";
import { agyRunner } from "../agents/runner.ts";
import { fetchGet, realSleep } from "../judges/fetch.ts";
import { buildProgram } from "./program.ts";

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
    ...(process.stdin.isTTY ? { ask: askTerminal } : {}),
  },
);

try {
  await program.parseAsync(process.argv);
} catch (error) {
  if (error instanceof CommanderError) process.exitCode = error.exitCode;
  else throw error;
}
