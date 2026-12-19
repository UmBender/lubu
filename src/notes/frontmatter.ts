// The YAML frontmatter of a vault note and its `lubu:` ids (ADR-T25-1).

export type Frontmatter =
  | { kind: "none" }
  | { kind: "mapping"; data: Readonly<Record<string, unknown>> }
  | { kind: "invalid"; message: string };

export type LubuIds =
  | { kind: "none" }
  | { kind: "ids"; ids: readonly string[] }
  | { kind: "invalid"; message: string };

/**
 * The block between a first `---` line (after an optional BOM) and the next
 * `---` line, parsed as YAML. No such block is `none`.
 */
export function readFrontmatter(text: string): Frontmatter {
  void text;
  throw new Error("todo");
}

/** The `lubu:` key of the frontmatter: one id or a list of ids. */
export function lubuIds(text: string): LubuIds {
  void text;
  throw new Error("todo");
}
