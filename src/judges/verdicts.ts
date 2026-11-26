import type { Verdict } from "../store/schema.ts";

// Judge verdicts → the database enum (ADR-T04-2). `null` means the
// submission is still being judged and is skipped.

export interface MappedVerdict {
  verdict: Verdict;
  /** The judge's own verdict when the enum has no equivalent (or loses detail). */
  message: string | null;
}

const CF: Readonly<Record<string, MappedVerdict>> = {
  OK: { verdict: "AC", message: null },
  WRONG_ANSWER: { verdict: "WA", message: null },
  CHALLENGED: { verdict: "WA", message: "CHALLENGED" },
  TIME_LIMIT_EXCEEDED: { verdict: "TLE", message: null },
  MEMORY_LIMIT_EXCEEDED: { verdict: "MLE", message: null },
  RUNTIME_ERROR: { verdict: "RE", message: null },
  COMPILATION_ERROR: { verdict: "CE", message: null },
  PRESENTATION_ERROR: { verdict: "PE", message: null },
};

const ATCODER_SAME = new Set(["AC", "WA", "TLE", "MLE", "RE", "CE"] as const);

function unknown(raw: string): MappedVerdict {
  return { verdict: "UNKNOWN", message: raw };
}

export function cfVerdict(raw: string | undefined): MappedVerdict | null {
  if (raw === undefined || raw === "" || raw === "TESTING") return null;
  return Object.hasOwn(CF, raw) ? (CF[raw] ?? unknown(raw)) : unknown(raw);
}

export function atcoderVerdict(raw: string): MappedVerdict | null {
  // Still judging: waiting (WJ), rejudge (WR), "Judging" or a progress like "3/10".
  if (raw === "" || raw === "WJ" || raw === "WR" || raw === "Judging" || /^\d+\/\d+/.test(raw)) {
    return null;
  }
  for (const v of ATCODER_SAME) if (v === raw) return { verdict: v, message: null };
  return unknown(raw);
}

const GEMPRO: Readonly<Record<string, MappedVerdict>> = {
  accepted: { verdict: "AC", message: null },
  wrong_answer: { verdict: "WA", message: null },
  time_limit_exceeded: { verdict: "TLE", message: null },
  memory_limit_exceeded: { verdict: "MLE", message: null },
  runtime_error: { verdict: "RE", message: null },
  compilation_error: { verdict: "CE", message: null },
  presentation_error: { verdict: "PE", message: null },
};

/** A gempro submission's verdict; null while it is not finished. */
export function gemproVerdict(status: string, raw: string | null): MappedVerdict | null {
  if (status !== "finished" || raw === null || raw === "") return null;
  return Object.hasOwn(GEMPRO, raw) ? (GEMPRO[raw] ?? unknown(raw)) : unknown(raw);
}
