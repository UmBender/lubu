import { readFileSync } from "node:fs";
import { Command, Option } from "commander";
import { z } from "zod";
import { loadTaxonomy } from "../taxonomy/load.ts";
import { DIMENSIONS, renderTree, type Dimension } from "../taxonomy/taxonomy.ts";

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
  const program = new Command("lubu")
    .description("Local competitive programming tutor")
    .version(packageVersion(), "-v, --version", "print the lubu version")
    .configureOutput({ writeOut: (text) => io.out(text), writeErr: (text) => io.err(text) })
    .exitOverride();

  program
    .command("taxonomy")
    .description("print the topic taxonomy as a tree")
    .addOption(
      new Option("-d, --dimension <dimension>", "which dimension to print")
        .choices(DIMENSIONS)
        .default("subject"),
    )
    .configureOutput({ writeOut: (text) => io.out(text), writeErr: (text) => io.err(text) })
    .exitOverride()
    .action((options: { dimension: Dimension }) => {
      io.out(renderTree(loadTaxonomy(), options.dimension));
    });

  return program;
}
