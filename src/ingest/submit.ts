import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database, Verdict } from "../store/schema.ts";
import type { CaptureDetails } from "./capture-input.ts";
import type { Identity } from "./identity.ts";

// `lubu submit`: one attempt with the code that was sent (ADR-T06-1).

export interface Submission {
  identity: Identity;
  verdict: Verdict;
  code: Uint8Array;
  ext: string;
  language: string;
  /** The file, relative to the comp repository, or absolute outside it. */
  sourceRef: string;
  participationId: number | null;
  details: CaptureDetails;
}

export interface Recorded {
  attemptId: number;
  problemId: string;
  /** The verdict the attempt has now. */
  verdict: string;
  /** Whether it completed an attempt `sync judges` had brought. */
  completed: boolean;
  warnings: string[];
}

export interface RecordOptions {
  db: Kysely<Database>;
  dataDir: string;
  clock: Clock;
}

export function recordSubmission(
  options: RecordOptions,
  submission: Submission,
): Promise<Recorded> {
  void options;
  throw new Error(`todo ${submission.sourceRef}`);
}

/** The problem of the latest attempt of a source file, or null. */
export function previousProblem(db: Kysely<Database>, sourceRef: string): Promise<string | null> {
  void db;
  throw new Error(`todo ${sourceRef}`);
}
