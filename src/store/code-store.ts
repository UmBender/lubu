/** SHA-256 of the bytes, in lowercase hex. */
export function sha256Hex(bytes: Uint8Array): string {
  void bytes;
  throw new Error("todo");
}

/** `code/<first two hex>/<sha256>.<ext>`, relative to the data folder (ADR-T03-2). */
export function codePath(sha256: string, ext: string): string {
  void sha256;
  void ext;
  throw new Error("todo");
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
  void dataDir;
  void bytes;
  void ext;
  throw new Error("todo");
}
