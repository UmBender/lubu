import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse, parseDocument } from "yaml";
import { z } from "zod";
import type { Env } from "./data-dir.ts";

// The user's own settings, outside git: `<data dir>/config.yaml` (T04).

export const PlanMixSchema = z.object({
  upsolve: z.number().int().min(0).optional(),
  "weak-topic": z.number().int().min(0).optional(),
  review: z.number().int().min(0).optional(),
  "new-problem": z.number().int().min(0).optional(),
});

export const PlanConfigSchema = z.object({
  size: z.number().int().min(0).optional(),
  mix: PlanMixSchema.optional(),
  contestOffset: z.number().optional(),
});

export const DEFAULT_NOTES_BLOCK_PROBLEMS = 10;

export const NotesBlockConfigSchema = z.object({
  problems: z.number().int().min(0).optional(),
  auto: z.boolean().optional(),
});

export const PeerBenchmarkConfigSchema = z.object({
  peerHalfWidth: z.number().int().min(0).optional(),
  higherLowOffset: z.number().int().min(0).optional(),
  higherHighOffset: z.number().int().min(0).optional(),
  minSampleSize: z.number().int().min(1).optional(),
});

export interface ResolvedNotesBlockConfig {
  problems: number;
  auto: boolean;
}

export const UserConfigSchema = z.object({
  handles: z
    .object({
      codeforces: z.string().min(1).optional(),
      atcoder: z.string().min(1).optional(),
    })
    .default({}),
  agents: z
    .object({
      classify: z
        .object({ simple: z.string().min(1).optional(), strong: z.string().min(1).optional() })
        .optional(),
      estimate: z
        .union([z.string().min(1), z.object({ model: z.string().min(1).optional() })])
        .optional(),
      eval: z
        .object({
          agent: z.enum(["agy", "claude"]).optional(),
          model: z.string().min(1).optional(),
          effort: z.enum(["low", "medium", "high"]).optional(),
        })
        .optional(),
    })
    .optional(),
  plan: PlanConfigSchema.optional(),
  /** Rating band widths and minimum sample size for contest peer benchmarks (ADR-T30-1). */
  benchmarks: PeerBenchmarkConfigSchema.optional(),
  /** The notes vault folder (ADR-T25-1). */
  notes: z.string().min(1).optional(),
  /** Generated block inside owner notes with `lubu:` (ADR-T28-1). */
  notes_block: NotesBlockConfigSchema.optional(),
  /** When local capture started: the first `lubu submit` (ADR-T06-1). */
  capture_since: z.union([z.iso.datetime({ offset: true }), z.iso.date()]).optional(),
});
export type UserConfig = z.infer<typeof UserConfigSchema>;

/** Writes `capture_since` unless the config already has one. */
export function recordCaptureSince(dataDir: string, since: string): void {
  if (loadUserConfig(dataDir).capture_since !== undefined) return;
  const file = configPath(dataDir);
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const document = parseDocument(text);
  let written: string;
  if (document.contents === null) {
    // Nothing but comments, which a rewrite of the document would move.
    const kept = text === "" || text.endsWith("\n") ? text : `${text}\n`;
    written = `${kept}capture_since: "${since}"\n`;
  } else {
    document.set("capture_since", since);
    written = String(document);
  }
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(file, written);
}

/**
 * The notes vault folder, or null when `notes` is not set (ADR-T25-1): `~`
 * is `HOME`, and a relative path is relative to the data folder.
 */
export function notesDir(config: UserConfig, env: Env, dataDir: string): string | null {
  const folder = config.notes;
  if (folder === undefined) return null;
  if (folder !== "~" && !folder.startsWith("~/")) return resolve(dataDir, folder);
  const home = env["HOME"];
  if (!home) throw new Error("cannot expand ~ in notes: HOME is not set");
  return resolve(home, folder.slice(2));
}

export function resolveNotesBlockConfig(config: UserConfig): ResolvedNotesBlockConfig {
  return {
    problems: config.notes_block?.problems ?? DEFAULT_NOTES_BLOCK_PROBLEMS,
    auto: config.notes_block?.auto ?? false,
  };
}

export function configPath(dataDir: string): string {
  return join(dataDir, "config.yaml");
}

/** The config file; a missing or empty file is an empty config. */
export function loadUserConfig(dataDir: string): UserConfig {
  const file = configPath(dataDir);
  if (!existsSync(file)) return { handles: {} };
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`invalid YAML in ${file}: ${(error as Error).message}`, { cause: error });
  }
  const parsed = UserConfigSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`invalid config ${file}: ${issues.join("; ")}`);
  }
  return parsed.data;
}
