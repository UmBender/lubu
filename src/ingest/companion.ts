import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { slugify } from "./identity.ts";

// Competitive Companion payload schema, URL mapping and sample writer (ADR-T18-1).

export const CompanionTestSchema = z.object({
  input: z.string(),
  output: z.string(),
});

export const CompanionBatchSchema = z.object({
  id: z.string().min(1),
  size: z.number().int().min(1),
});

export const CompanionPayloadSchema = z.object({
  name: z.string().min(1),
  group: z.string().default(""),
  url: z.string().url(),
  tests: z.array(CompanionTestSchema),
  batch: CompanionBatchSchema.optional(),
});

export type CompanionPayload = z.infer<typeof CompanionPayloadSchema>;

export interface CompanionTarget {
  /** Unit folder relative to ~/comp (e.g. `contest/cf/2293`, `questions/foo`). */
  unit: string;
  /** Problem subfolder name inside `samples/` (e.g. `a`, `c1`, `INCMEX`, `main`). */
  problem: string;
}

/** How `lubu listen` places a problem (ADR-T21-1). */
export interface CompanionOptions {
  /** Every problem goes to `questions/<slug>/`, whatever the judge. */
  question?: boolean;
}

export interface CompanionSaved {
  unit: string;
  problem: string;
  sampleCount: number;
  writeupCreated: boolean;
  /** A question folder got its new `README.md` (ADR-T21-1). */
  readmeCreated: boolean;
  /** The folder got its new empty `sketch.draw` (ADR-T21-1). */
  sketchCreated: boolean;
  batch?: { id: string; size: number };
}

export type CompanionResult =
  { ok: true; status: 200; saved: CompanionSaved } | { ok: false; status: 400; error: string };

const WRITEUP_TEMPLATE = [
  "---",
  "video:",
  "---",
  "",
  "## Experiência no contest",
  "",
  "## Soluções",
  "",
].join("\n");

/** Maps a Competitive Companion problem URL to its L8 contest or L4 question target. */
export function targetForCompanion(
  url: string,
  name: string,
  options: CompanionOptions = {},
): CompanionTarget {
  if (options.question === true) throw new Error("todo");
  const parsed = new URL(url);
  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  const segments = parsed.pathname.split("/").filter((s) => s !== "");
  const [first, second, third, fourth] = segments;

  if (host === "codeforces.com") {
    if ((first === "contest" || first === "gym") && second && third === "problem" && fourth) {
      return { unit: `contest/cf/${second}`, problem: fourth.toLowerCase() };
    }
    if (first === "problemset" && second === "problem" && third && fourth) {
      return { unit: `contest/cf/${third}`, problem: fourth.toLowerCase() };
    }
  } else if (
    host === "atcoder.jp" &&
    first === "contests" &&
    second &&
    third === "tasks" &&
    fourth
  ) {
    const contest = second.toLowerCase();
    const prefix = `${contest}_`;
    const taskLower = fourth.toLowerCase();
    const problem = taskLower.startsWith(prefix)
      ? taskLower.slice(prefix.length)
      : (taskLower.split("_").at(-1) ?? taskLower);
    return { unit: `contest/atcoder/${contest}`, problem };
  } else if (host === "codechef.com") {
    if (first && second === "problems" && third) {
      return { unit: `contest/codechef/${first.toUpperCase()}`, problem: third.toUpperCase() };
    }
    if (first === "problems" && second) {
      return { unit: `questions/${slugify(second)}`, problem: "main" };
    }
  }

  const slug = slugify(name) || "problem";
  return { unit: `questions/${slug}`, problem: "main" };
}

/** Writes `<unit>/samples/<problem>/<k>.in|.out` and a new `writeup.md` template if absent. */
export function writeCompanionProblem(
  repo: string,
  payload: CompanionPayload,
  options: CompanionOptions = {},
): CompanionSaved {
  const { unit, problem } = targetForCompanion(payload.url, payload.name, options);
  const unitDir = join(repo, unit);
  const samplesDir = join(unitDir, "samples", problem);
  mkdirSync(samplesDir, { recursive: true });
  payload.tests.forEach((test, index) => {
    const num = index + 1;
    writeFileSync(join(samplesDir, `${num}.in`), test.input);
    writeFileSync(join(samplesDir, `${num}.out`), test.output);
  });
  const writeupPath = join(unitDir, "writeup.md");
  let writeupCreated = false;
  if (!existsSync(writeupPath)) {
    writeFileSync(writeupPath, WRITEUP_TEMPLATE);
    writeupCreated = true;
  }
  return {
    unit,
    problem,
    sampleCount: payload.tests.length,
    writeupCreated,
    readmeCreated: false,
    sketchCreated: false,
    ...(payload.batch === undefined ? {} : { batch: payload.batch }),
  };
}

/** Validates a raw HTTP request body from Competitive Companion and saves its samples. */
export function handleCompanionRequest(
  repo: string,
  body: string,
  options: CompanionOptions = {},
): CompanionResult {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return { ok: false, status: 400, error: "invalid JSON" };
  }
  const parsed = CompanionPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    return { ok: false, status: 400, error: issues.join("; ") };
  }
  return { ok: true, status: 200, saved: writeCompanionProblem(repo, parsed.data, options) };
}
