import { readFileSync } from "node:fs";
import { Command } from "commander";
import { z } from "zod";

const PackageJson = z.object({ version: z.string().min(1) });

/** The version in package.json (two levels up from src/cli/ and dist/cli/). */
export function packageVersion(): string {
  const raw: unknown = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  );
  return PackageJson.parse(raw).version;
}

/** Where the program writes; tests capture it instead of the real stdout. */
export interface Output {
  out(text: string): void;
  err(text: string): void;
}

/** The `lubu` command tree. Commands are added here as tasks land. */
export function buildProgram(io: Output): Command {
  return new Command("lubu")
    .description("Local competitive programming tutor")
    .version(packageVersion(), "-v, --version", "print the lubu version")
    .configureOutput({ writeOut: (text) => io.out(text), writeErr: (text) => io.err(text) })
    .exitOverride();
}
