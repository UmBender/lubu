import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readmeLink, slugify } from "./identity.ts";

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

/** The writeup.md `lubu listen` creates; also what `lubu commit` calls default (ADR-T22-1). */
export const WRITEUP_TEMPLATE = [
  "---",
  "video:",
  "---",
  "",
  "## Experiência no contest",
  "",
  "## Soluções",
  "",
].join("\n");

/** A question folder already holds another problem (ADR-T21-1). */
export class CompanionConflictError extends Error {}

/** The letter prefix of a Codeforces ("C1. ") or AtCoder ("E - ") problem name. */
const LETTER_PREFIX = /^[A-Za-z]\d?(?:\.\s*|\s+-\s+)/;
const LETTERED_HOSTS: ReadonlySet<string> = new Set(["codeforces.com", "atcoder.jp"]);

function hostOf(url: URL): string {
  return url.hostname.replace(/^www\./, "").toLowerCase();
}

/** The problem name without the Codeforces or AtCoder letter prefix. */
export function companionTitle(url: string, name: string): string {
  const trimmed = name.trim();
  if (!LETTERED_HOSTS.has(hostOf(new URL(url)))) return trimmed;
  return trimmed.replace(LETTER_PREFIX, "").trim();
}

/** The folder name of a question: the slug with `_` between words (ADR-T23-1). */
function questionSlug(text: string): string {
  return slugify(text).replace(/-/g, "_");
}

function questionTarget(url: string, name: string): CompanionTarget {
  const slug = questionSlug(companionTitle(url, name)) || "problem";
  return { unit: `questions/${slug}`, problem: "main" };
}

/** Maps a Competitive Companion problem URL to its L8 contest or L4 question target. */
export function targetForCompanion(
  url: string,
  name: string,
  options: CompanionOptions = {},
): CompanionTarget {
  if (options.question === true) return questionTarget(url, name);
  const parsed = new URL(url);
  const host = hostOf(parsed);
  const segments = parsed.pathname.split("/").filter((s) => s !== "");
  const [first, second, third, fourth] = segments;

  if (host === "codeforces.com") {
    if ((first === "contest" || first === "gym") && second && third === "problem" && fourth) {
      return { unit: `contest/cf/${second}`, problem: fourth.toLowerCase() };
    }
    if (first === "problemset" && second === "problem" && third && fourth) {
      return questionTarget(url, name);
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
      return { unit: `questions/${questionSlug(second)}`, problem: "main" };
    }
  }

  return questionTarget(url, name);
}

function readmeTemplate(title: string, url: string): string {
  return [`# ${title}`, "", "<br>", `refs: "${url}"`, "", "", "<br>", "", "## Solução", ""].join(
    "\n",
  );
}

/** Writes `path` with `text` unless it exists; true when it was created. */
function createIfAbsent(path: string, text: string): boolean {
  if (existsSync(path)) return false;
  writeFileSync(path, text);
  return true;
}

/**
 * Writes `<unit>/samples/<problem>/<k>.in|.out` and, only when absent, an empty
 * `sketch.draw` plus a `writeup.md` (contest) or `README.md` (question) template.
 * Throws CompanionConflictError, writing nothing, when the question folder's
 * README links another problem.
 */
export function writeCompanionProblem(
  repo: string,
  payload: CompanionPayload,
  options: CompanionOptions = {},
): CompanionSaved {
  const { unit, problem } = targetForCompanion(payload.url, payload.name, options);
  const unitDir = join(repo, unit);
  const question = unit.startsWith("questions/");
  const readmePath = join(unitDir, "README.md");
  if (question && existsSync(readmePath)) {
    const link = readmeLink(readFileSync(readmePath, "utf8"));
    if (link !== null && link !== payload.url) {
      throw new CompanionConflictError(`${unit} already holds ${link}`);
    }
  }
  const samplesDir = join(unitDir, "samples", problem);
  mkdirSync(samplesDir, { recursive: true });
  payload.tests.forEach((test, index) => {
    const num = index + 1;
    writeFileSync(join(samplesDir, `${num}.in`), test.input);
    writeFileSync(join(samplesDir, `${num}.out`), test.output);
  });
  const writeupCreated = !question && createIfAbsent(join(unitDir, "writeup.md"), WRITEUP_TEMPLATE);
  const readmeCreated =
    question &&
    createIfAbsent(
      readmePath,
      readmeTemplate(companionTitle(payload.url, payload.name), payload.url),
    );
  const sketchCreated = createIfAbsent(join(unitDir, "sketch.draw"), "");
  return {
    unit,
    problem,
    sampleCount: payload.tests.length,
    writeupCreated,
    readmeCreated,
    sketchCreated,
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
  try {
    return { ok: true, status: 200, saved: writeCompanionProblem(repo, parsed.data, options) };
  } catch (error) {
    if (!(error instanceof CompanionConflictError)) throw error;
    return { ok: false, status: 400, error: error.message };
  }
}
