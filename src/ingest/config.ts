import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";

// The versioned rules and overrides of the comp import (ADR-T02-1):
// data/comp-import.yaml and data/comp-overrides.yaml.

// data/ sits two levels up from both src/ingest/ and dist/ingest/.
export const IMPORT_RULES_PATH = new URL("../../data/comp-import.yaml", import.meta.url);
export const OVERRIDES_PATH = new URL("../../data/comp-overrides.yaml", import.meta.url);

export type ExcludeKind = "root" | "dir" | "file" | "commit";

export interface ExcludeRule {
  kind: ExcludeKind;
  value: string;
  reason: string;
  /** Real paths the rule excludes (path rules only). */
  examples: string[];
  /** The commit subject (commit rules only). */
  subject: string | null;
}

export interface Language {
  ext: string;
  name: string;
}

export interface ImportRules {
  /** Source extensions, in order of preference. */
  languages: Language[];
  exclude: ExcludeRule[];
}

/** A problem or contest id, `<site>:<code>` (ADR-T03-2). */
export const ProblemId = z.string().regex(/^[a-z][a-z0-9]*:[A-Za-z0-9][A-Za-z0-9_.-]*$/);

export interface Override {
  /** A file or folder of the repository, without a trailing slash. */
  path: string;
  ignore: boolean;
  problem: string | null;
  contest: string | null;
  name: string | null;
  url: string | null;
  reason: string;
}

const EXCLUDE_KINDS = ["root", "dir", "file", "commit"] as const;

const RawExcludeRule = z
  .object({
    root: z.string().min(1).optional(),
    dir: z.string().min(1).optional(),
    file: z.string().min(1).optional(),
    commit: z
      .string()
      .regex(/^[0-9a-f]{7,40}$/, "a commit is 7 to 40 lowercase hex digits")
      .optional(),
    reason: z.string().min(1),
    examples: z.array(z.string().min(1)).optional(),
    subject: z.string().optional(),
  })
  .strict()
  .superRefine((rule, ctx) => {
    const kinds = EXCLUDE_KINDS.filter((kind) => rule[kind] !== undefined);
    if (kinds.length !== 1) {
      ctx.addIssue({
        code: "custom",
        message: `a rule has exactly one of root, dir, file, commit (got ${kinds.length})`,
      });
    } else if (kinds[0] !== "commit" && (rule.examples ?? []).length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["examples"],
        message: "a path rule lists real examples",
      });
    }
  });

const RawImportRules = z
  .object({
    version: z.literal(1),
    languages: z
      .array(z.object({ ext: z.string().regex(/^[a-z0-9]+$/), name: z.string().min(1) }).strict())
      .min(1),
    exclude: z.array(RawExcludeRule),
  })
  .strict();

const RawOverride = z
  .object({
    path: z.string().min(1),
    ignore: z.boolean().optional(),
    problem: ProblemId.optional(),
    contest: ProblemId.optional(),
    name: z.string().min(1).optional(),
    url: z.string().min(1).optional(),
    reason: z.string().min(1),
  })
  .strict()
  .superRefine((o, ctx) => {
    const set = [o.ignore === true, o.problem !== undefined, o.contest !== undefined];
    if (set.filter(Boolean).length !== 1) {
      ctx.addIssue({
        code: "custom",
        message: "an override has exactly one of ignore: true, problem, contest",
      });
    }
  });

const RawOverrides = z
  .object({ version: z.literal(1), overrides: z.array(RawOverride).nullish() })
  .strict();

/** Parses YAML and checks its shape; throws one line per issue. */
function parseYaml<T>(text: string, schema: z.ZodType<T>, what: string): T {
  let data: unknown;
  try {
    data = parse(text);
  } catch (error) {
    throw new Error(`invalid YAML in the ${what}: ${String(error)}`, { cause: error });
  }
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`invalid ${what}:\n${issues.join("\n")}`);
  }
  return result.data;
}

/** Parses data/comp-import.yaml; throws naming the bad field. */
export function parseImportRules(text: string): ImportRules {
  const raw = parseYaml(text, RawImportRules, "import rules");
  return {
    languages: raw.languages,
    exclude: raw.exclude.map((rule): ExcludeRule => {
      const kind = EXCLUDE_KINDS.find((k) => rule[k] !== undefined) ?? "commit";
      return {
        kind,
        value: rule[kind] ?? "",
        reason: rule.reason,
        examples: kind === "commit" ? [] : (rule.examples ?? []),
        subject: kind === "commit" ? (rule.subject ?? null) : null,
      };
    }),
  };
}

export function loadImportRules(path: URL | string = IMPORT_RULES_PATH): ImportRules {
  return parseImportRules(readFileSync(path, "utf8"));
}

/** Parses data/comp-overrides.yaml; throws naming the bad field. */
export function parseOverrides(text: string): Override[] {
  const raw = parseYaml(text, RawOverrides, "overrides");
  return (raw.overrides ?? []).map((o) => ({
    path: o.path.replace(/\/+$/, ""),
    ignore: o.ignore ?? false,
    problem: o.problem ?? null,
    contest: o.contest ?? null,
    name: o.name ?? null,
    url: o.url ?? null,
    reason: o.reason,
  }));
}

export function loadOverrides(path: URL | string = OVERRIDES_PATH): Override[] {
  return parseOverrides(readFileSync(path, "utf8"));
}

/** Whether a root, dir or file rule covers `path` (commit rules never do). */
export function ruleMatches(rule: ExcludeRule, path: string): boolean {
  const segments = path.split("/");
  switch (rule.kind) {
    case "root":
      return path.startsWith(rule.value);
    case "dir": {
      const dirs = segments.slice(0, -1);
      // `contest/atcoder/<contest>/...` is the L8 site folder, not an ACL copy (ADR-T17-1).
      const start =
        rule.value === "atcoder" &&
        dirs[0] === "contest" &&
        dirs[1] === "atcoder" &&
        dirs.length >= 3
          ? 2
          : 0;
      return dirs.slice(start).includes(rule.value);
    }
    case "file":
      return segments.at(-1) === rule.value;
    case "commit":
      return false;
  }
}

/** The first root, dir or file rule that excludes `path`. */
export function pathExclusion(path: string, rules: ImportRules): ExcludeRule | null {
  return rules.exclude.find((rule) => ruleMatches(rule, path)) ?? null;
}

/** The commit rule whose hash prefix matches `hash`. */
export function commitExclusion(hash: string, rules: ImportRules): ExcludeRule | null {
  return (
    rules.exclude.find((rule) => rule.kind === "commit" && hash.startsWith(rule.value)) ?? null
  );
}

/** The override with the longest path that is `path` or one of its folders. */
export function findOverride(path: string, overrides: readonly Override[]): Override | null {
  let best: Override | null = null;
  for (const o of overrides) {
    if (o.path !== path && !path.startsWith(`${o.path}/`)) continue;
    if (best === null || o.path.length > best.path.length) best = o;
  }
  return best;
}
