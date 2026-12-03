import { VERDICTS, Verdict } from "../store/schema.ts";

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
  const parsed = Verdict.safeParse(text.toUpperCase());
  if (!parsed.success) {
    throw new Error(`unknown verdict "${text}": use one of ${VERDICTS.join(", ")}`);
  }
  return parsed.data;
}

/** The failed test of `--test`: a whole number from 1. */
export function parseTestNumber(text: string): number {
  if (!/^[1-9]\d*$/.test(text)) {
    throw new Error(`--test "${text}": give the number of the failed test, from 1`);
  }
  return Number(text);
}

/** A number with an optional unit; only a number with the larger unit has decimals. */
function measure(text: string, base: string, large: string, factor: number): number | null {
  const match = new RegExp(`^(\\d+(?:\\.\\d+)?)(${base}|${large})?$`, "i").exec(text);
  if (match === null) return null;
  const [, digits = "", unit = base] = match;
  const isLarge = unit.toLowerCase() === large;
  if (!isLarge && digits.includes(".")) return null;
  return Math.round(Number(digits) * (isLarge ? factor : 1));
}

/** `46`, `46ms` or `1.5s`, in milliseconds. */
export function parseTimeMs(text: string): number {
  const ms = measure(text, "ms", "s", 1000);
  if (ms === null) throw new Error(`--time "${text}": give it as 46, 46ms or 1.5s`);
  return ms;
}

/** `256`, `256kb` or `256mb`, in KB. */
export function parseMemoryKb(text: string): number {
  const kb = measure(text, "kb", "mb", 1024);
  if (kb === null) throw new Error(`--memory "${text}": give it as 256, 256kb or 256mb`);
  return kb;
}

const BARE_ID = /^[A-Za-z0-9-]+$/;
const URL_ID = /^(?:\d+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** The id at the end of a `…/submission(s)/…/<id>` URL, or null. */
function idInUrl(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const path = url.pathname.split("/").filter((segment) => segment !== "");
  if (!path.some((segment) => /^submissions?$/.test(segment))) return null;
  const last = path.at(-1) ?? "";
  return URL_ID.test(last) ? last : null;
}

/** A submission id, or the URL of one submission. */
export function parseSubmissionRef(text: string): string {
  const id = BARE_ID.test(text) ? text : idInUrl(text);
  if (id === null) {
    throw new Error(`--submission "${text}": give the submission id or the URL of one submission`);
  }
  return id;
}

const optional = <T>(text: string | undefined, parse: (value: string) => T): T | null =>
  text === undefined ? null : parse(text);

const words = (text: string | undefined): string | null => (text ?? "").trim() || null;

export function parseDetails(raw: RawDetails): CaptureDetails {
  return {
    failedTest: optional(raw.test, parseTestNumber),
    timeMs: optional(raw.time, parseTimeMs),
    memoryKb: optional(raw.memory, parseMemoryKb),
    message: words(raw.msg),
    note: words(raw.note),
    externalId: optional(raw.submission, parseSubmissionRef),
  };
}
