import type { JudgeHttp } from "./http.ts";

// The text of a problem statement, for the classifier only (ADR-T08-1): it
// lives in memory and is never written to the database, the cache or a log
// (ADR-0003). Callers pass a client without the disk cache.

export const STATEMENT_LIMIT = 12_000;

export interface StatementSource {
  site: string;
  code: string;
  url: string | null;
}

export function statementUrl(problem: StatementSource): string | null {
  void problem;
  throw new Error("todo");
}

/** The statement text of a page (or of the gempro API answer), cut at STATEMENT_LIMIT. */
export function extractStatement(site: string, body: string): string | null {
  void site;
  void body;
  throw new Error("todo");
}

export async function fetchStatement(
  http: JudgeHttp,
  problem: StatementSource,
): Promise<string | null> {
  void http;
  void problem;
  return Promise.reject(new Error("todo"));
}
