import { load } from "cheerio";
import { CF_SITE_URL } from "./codeforces.ts";
import { CSES_SITE_URL } from "./cses.ts";
import { GEMPRO_API } from "./gempro.ts";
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
  switch (problem.site) {
    case "cf": {
      const match = /^(\d+)([A-Za-z]\d*)$/.exec(problem.code);
      if (match?.[1] === undefined || match[2] === undefined) return null;
      const contest = Number(match[1]);
      return contest >= 100_000
        ? `${CF_SITE_URL}/gym/${contest}/problem/${match[2]}`
        : `${CF_SITE_URL}/problemset/problem/${contest}/${match[2]}`;
    }
    case "atcoder":
      return problem.url;
    case "cses":
      return `${CSES_SITE_URL}/problemset/task/${problem.code}`;
    case "gempro":
      return `${GEMPRO_API}/problems/${encodeURIComponent(problem.code)}`;
    default:
      return null;
  }
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();
const cut = (text: string) => (text === "" ? null : text.slice(0, STATEMENT_LIMIT));

function gemproText(body: string): string | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof json !== "object" || json === null) return null;
  const field = (key: string) => {
    const value = (json as Record<string, unknown>)[key];
    return typeof value === "string" ? value : "";
  };
  return [
    field("statementBody"),
    `Input: ${field("inputDescription")}`,
    `Output: ${field("outputDescription")}`,
  ].join("\n\n");
}

/** The statement text of a page (or of the gempro API answer), cut at STATEMENT_LIMIT. */
export function extractStatement(site: string, body: string): string | null {
  if (site === "gempro") {
    const text = gemproText(body);
    return text === null ? null : cut(text);
  }
  const selector: Record<string, string> = {
    cf: ".problem-statement",
    atcoder: "#task-statement .lang-en",
    cses: ".content",
  };
  const chosen = selector[site];
  if (chosen === undefined) return null;
  const $ = load(body);
  const found = site === "atcoder" ? $(chosen) : $(chosen).first();
  return cut(squash(found.text()));
}

export async function fetchStatement(
  http: JudgeHttp,
  problem: StatementSource,
): Promise<string | null> {
  const url = statementUrl(problem);
  if (url === null) return null;
  return extractStatement(problem.site, await http.getText(url));
}
