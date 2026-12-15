import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { classifyPath } from "../../ingest/layout.ts";

// The samples that `lubu listen` saves in a unit, and the output comparison
// (ADR-T18-1, ADR-T07b-1).

export interface Sample {
  /** The file name without its extension ("1"). */
  name: string;
  input: string;
  expected: string;
}

/** The complete samples (`<k>.in` and `<k>.out`) of the problem of a comp file. */
export function readSamples(repo: string, sourceRef: string | null): Sample[] {
  const layout = sourceRef === null ? null : classifyPath(sourceRef);
  if (layout === null) return [];
  const root = join(repo, layout.unit, "samples");
  if (!existsSync(root)) return [];
  const problem = (layout.siteContest?.problem ?? layout.letter ?? "main").toLowerCase();
  const folder = readdirSync(root).find((name) => name.toLowerCase() === problem);
  if (folder === undefined) return [];
  const dir = join(root, folder);
  const files = new Set(readdirSync(dir));
  return [...files]
    .filter((file) => file.endsWith(".in"))
    .map((file) => file.slice(0, -".in".length))
    .filter((name) => files.has(`${name}.out`))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => ({
      name,
      input: readFileSync(join(dir, `${name}.in`), "utf8"),
      expected: readFileSync(join(dir, `${name}.out`), "utf8"),
    }));
}

const MAX_DIFF_LINES = 3;
const MAX_LINE_CHARS = 80;

function outputLines(text: string): string[] {
  const lines = text.split("\n").map((line) => line.trimEnd());
  while (lines.at(-1) === "") lines.pop();
  return lines;
}

function quote(line: string | undefined): string {
  if (line === undefined) return "the end of the output";
  return line.length > MAX_LINE_CHARS ? `"${line.slice(0, MAX_LINE_CHARS)}…"` : `"${line}"`;
}

/**
 * The first differing lines, or null when both outputs have the same lines.
 * Spaces at the end of a line and blank lines at the end do not count.
 */
export function outputDiff(expected: string, actual: string): string | null {
  const want = outputLines(expected);
  const got = outputLines(actual);
  const shown: string[] = [];
  let differing = 0;
  for (let i = 0; i < Math.max(want.length, got.length); i++) {
    if (want[i] === got[i]) continue;
    differing += 1;
    if (differing > MAX_DIFF_LINES) continue;
    shown.push(`line ${i + 1}: expected ${quote(want[i])}, got ${quote(got[i])}`);
  }
  if (differing === 0) return null;
  if (differing > MAX_DIFF_LINES) shown.push(`and ${differing - MAX_DIFF_LINES} more line(s)`);
  return shown.join("\n");
}
