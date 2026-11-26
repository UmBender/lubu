import type { Verdict } from "../store/schema.ts";

// Judge verdicts → the database enum (ADR-T04-2). `null` means the
// submission is still being judged and is skipped.

export interface MappedVerdict {
  verdict: Verdict;
  /** The judge's own verdict when the enum has no equivalent (or loses detail). */
  message: string | null;
}

export function cfVerdict(raw: string | undefined): MappedVerdict | null {
  void raw;
  throw new Error("todo");
}

export function atcoderVerdict(raw: string): MappedVerdict | null {
  void raw;
  throw new Error("todo");
}
