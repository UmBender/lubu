import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const SHA256 = /^[0-9a-f]{64}$/;
const EXTENSION = /^[a-z0-9]+$/;

/** SHA-256 of the bytes, in lowercase hex. */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function checkExtension(ext: string): void {
  if (!EXTENSION.test(ext)) throw new Error(`invalid code extension: ${JSON.stringify(ext)}`);
}

/** `code/<first two hex>/<sha256>.<ext>`, relative to the data folder (ADR-T03-2). */
export function codePath(sha256: string, ext: string): string {
  if (!SHA256.test(sha256)) throw new Error(`invalid sha256: ${JSON.stringify(sha256)}`);
  checkExtension(ext);
  return `code/${sha256.slice(0, 2)}/${sha256}.${ext}`;
}

export interface StoredCode {
  sha256: string;
  /** Relative to the data folder. */
  path: string;
  /** False when a file with this content was already there. */
  created: boolean;
}

/** Writes the bytes under their hash path, never overwriting a file. */
export function storeCode(dataDir: string, bytes: Uint8Array, ext: string): StoredCode {
  checkExtension(ext);
  const sha256 = sha256Hex(bytes);
  const path = codePath(sha256, ext);
  const target = join(dataDir, path);
  if (existsSync(target)) return { sha256, path, created: false };
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes, { flag: "wx" });
  return { sha256, path, created: true };
}
