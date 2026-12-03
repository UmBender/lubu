import type { Verdict } from "../store/schema.ts";

// What `lubu submit` is told about an attempt (ADR-T06-1). Pure parsers: a
// malformed value is refused, never guessed.

/** The optional fields of an attempt. */
export interface CaptureDetails {
  failedTest: number | null;
  timeMs: number | null;
  memoryKb: number | null;
  message: string | null;
  note: string | null;
  /** The judge's submission id. */
  externalId: string | null;
}

/** The same fields as the flags give them. */
export interface RawDetails {
  test?: string;
  time?: string;
  memory?: string;
  msg?: string;
  note?: string;
  submission?: string;
}

export function parseVerdict(text: string): Verdict {
  throw new Error(`todo ${text}`);
}

/** The failed test of `--test`: a whole number from 1. */
export function parseTestNumber(text: string): number {
  throw new Error(`todo ${text}`);
}

/** `46`, `46ms` or `1.5s`, in milliseconds. */
export function parseTimeMs(text: string): number {
  throw new Error(`todo ${text}`);
}

/** `256`, `256kb` or `256mb`, in KB. */
export function parseMemoryKb(text: string): number {
  throw new Error(`todo ${text}`);
}

/** A submission id, or the URL of one submission. */
export function parseSubmissionRef(text: string): string {
  throw new Error(`todo ${text}`);
}

export function parseDetails(raw: RawDetails): CaptureDetails {
  throw new Error(`todo ${JSON.stringify(raw)}`);
}
