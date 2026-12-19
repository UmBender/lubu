import { parse } from "yaml";

// The YAML frontmatter of a vault note and its `lubu:` ids (ADR-T25-1).

export type Frontmatter =
  | { kind: "none" }
  | { kind: "mapping"; data: Readonly<Record<string, unknown>> }
  | { kind: "invalid"; message: string };

export type LubuIds =
  | { kind: "none" }
  | { kind: "ids"; ids: readonly string[] }
  | { kind: "invalid"; message: string };

const FENCE = "---";
const LUBU_TYPE = "lubu: expected an id or a list of ids";

/**
 * The block between a first `---` line (after an optional BOM) and the next
 * `---` line, parsed as YAML. No such block is `none`.
 */
export function readFrontmatter(text: string): Frontmatter {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const isFence = (line: string) => line.trimEnd() === FENCE;
  if (!isFence(lines[0] ?? "")) return { kind: "none" };
  const end = lines.findIndex((line, i) => i > 0 && isFence(line));
  if (end === -1) return { kind: "none" };
  let data: unknown;
  try {
    // "error": YAML errors throw, warnings are not printed.
    data = parse(lines.slice(1, end).join("\n"), { logLevel: "error" });
  } catch (error) {
    const firstLine = (error as Error).message.replace(/\n[\s\S]*$/, "");
    return { kind: "invalid", message: `invalid YAML: ${firstLine}` };
  }
  if (data === null || data === undefined) return { kind: "mapping", data: {} };
  if (typeof data !== "object" || Array.isArray(data)) {
    return { kind: "invalid", message: "frontmatter is not a mapping" };
  }
  return { kind: "mapping", data: data as Record<string, unknown> };
}

/** The `lubu:` key of the frontmatter: one id or a list of ids. */
export function lubuIds(text: string): LubuIds {
  const frontmatter = readFrontmatter(text);
  if (frontmatter.kind !== "mapping") return frontmatter;
  if (!Object.hasOwn(frontmatter.data, "lubu")) return { kind: "none" };
  const value = frontmatter.data["lubu"];
  if (typeof value === "string") return { kind: "ids", ids: [value] };
  if (Array.isArray(value) && value.every((id) => typeof id === "string")) {
    return { kind: "ids", ids: [...new Set<string>(value)] };
  }
  return { kind: "invalid", message: LUBU_TYPE };
}
