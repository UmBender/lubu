import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, sep } from "node:path";

// Atomic, confined writes into the owner's notes vault (ADR-T25-1, ADR-T26-1).

export type WriteVaultResult = "created" | "changed" | "unchanged";

interface CheckedTarget {
  fullPath: string;
  mode: number | null;
}

function isInside(root: string, target: string): boolean {
  return target === root || target.startsWith(`${root}${sep}`);
}

function resolveTarget(
  vault: string,
  relPath: string,
  allowed: readonly string[],
): CheckedTarget {
  const vaultStat = statSync(vault, { throwIfNoEntry: false });
  if (vaultStat === undefined) throw new Error(`notes folder not found: ${vault}`);
  if (!vaultStat.isDirectory()) throw new Error(`notes folder is not a folder: ${vault}`);
  const vaultReal = realpathSync(vault);

  if (relPath === "" || relPath.includes("\0") || relPath.includes("\\") || isAbsolute(relPath)) {
    throw new Error(`refusing unsafe vault path: ${relPath}`);
  }
  const parts = relPath.split("/").map((part) => part.normalize("NFC"));
  const top = parts[0] as string;
  if (parts.length < 2 || parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new Error(`refusing unsafe vault path: ${relPath}`);
  }
  const allowedSet = new Set(allowed.map((folder) => folder.normalize("NFC")));
  if (!allowedSet.has(top)) {
    throw new Error(`refusing write outside allowed vault folders: ${relPath}`);
  }

  let current = vaultReal;
  let mode: number | null = null;
  for (let i = 0; i < parts.length; i++) {
    current = join(current, parts[i] as string);
    const entry = lstatSync(current, { throwIfNoEntry: false });
    if (entry === undefined) continue;
    let resolved: string;
    try {
      resolved = realpathSync(current);
    } catch (error) {
      throw new Error(`refusing broken symlink in vault: ${relPath}`, { cause: error });
    }
    if (!isInside(vaultReal, resolved)) {
      throw new Error(`refusing path outside vault via symlink: ${relPath}`);
    }
    if (i === parts.length - 1) {
      const targetStat = statSync(resolved);
      if (targetStat.isDirectory()) {
        throw new Error(`target is a directory, not a file: ${relPath}`);
      }
      mode = targetStat.mode & 0o777;
    }
  }
  return { fullPath: current, mode };
}

function classify(target: CheckedTarget, nextBytes: Buffer): WriteVaultResult {
  if (target.mode === null) return "created";
  return readFileSync(target.fullPath).equals(nextBytes) ? "unchanged" : "changed";
}

/**
 * Checks what `writeVaultFile` would do for `relPath` inside `vault`, refusing
 * unsafe paths and symlinks escaping the vault, without modifying disk.
 */
export function previewVaultFile(
  vault: string,
  relPath: string,
  content: string,
  allowed: readonly string[],
): WriteVaultResult {
  const target = resolveTarget(vault, relPath, allowed);
  return classify(target, Buffer.from(content, "utf8"));
}

/**
 * Atomically writes UTF-8 `content` to `relPath` inside `vault`, restricted
 * to the top-level folders in `allowed`. Never runs git and never touches an
 * unchanged file.
 */
export function writeVaultFile(
  vault: string,
  relPath: string,
  content: string,
  allowed: readonly string[],
): WriteVaultResult {
  const target = resolveTarget(vault, relPath, allowed);
  const nextBytes = Buffer.from(content, "utf8");
  const status = classify(target, nextBytes);
  if (status === "unchanged") return "unchanged";

  const dir = dirname(target.fullPath);
  mkdirSync(dir, { recursive: true });
  const temporary = join(dir, `.${basename(target.fullPath)}.${process.pid}.tmp`);
  try {
    writeFileSync(temporary, nextBytes);
    if (target.mode !== null) chmodSync(temporary, target.mode);
    renameSync(temporary, target.fullPath);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return status;
}
