import { CommanderError } from "commander";
import { buildProgram } from "./program.ts";

// Entry point of the `lubu` command (bin/lubu.js). Real time, randomness and
// I/O are wired here and handed down; the rest of src/ never reaches for them.
const program = buildProgram({
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});

try {
  await program.parseAsync(process.argv);
} catch (error) {
  if (error instanceof CommanderError) process.exitCode = error.exitCode;
  else throw error;
}
