// Atomic, confined writes into the owner's notes vault (ADR-T25-1, ADR-T26-1).

export type WriteVaultResult = "created" | "changed" | "unchanged";

/**
 * Checks what `writeVaultFile` would do for `relPath` inside `vault`, refusing
 * unsafe paths and symlinks escaping the vault, without modifying disk.
 */
export function previewVaultFile(
  _vault: string,
  _relPath: string,
  _content: string,
  _allowed: readonly string[],
): WriteVaultResult {
  throw new Error("todo");
}

/**
 * Atomically writes UTF-8 `content` to `relPath` inside `vault`, restricted
 * to the top-level folders in `allowed`. Never runs git and never touches an
 * unchanged file.
 */
export function writeVaultFile(
  _vault: string,
  _relPath: string,
  _content: string,
  _allowed: readonly string[],
): WriteVaultResult {
  throw new Error("todo");
}
