import type { JudgeHttp } from "./http.ts";

// The CSES problem set page (HTML, read with cheerio; ADR-T04-1).

export const CSES_LIST_URL = "https://cses.fi/problemset/";
export const CSES_SITE_URL = "https://cses.fi";

export interface CsesTask {
  code: string;
  name: string;
  category: string;
}

/** Every task of the list page, in page order, with its section as category. */
export function parseCsesList(html: string): CsesTask[] {
  void html;
  throw new Error("todo");
}

export interface CsesApi {
  tasks(): Promise<CsesTask[]>;
}

export function csesApi(http: JudgeHttp): CsesApi {
  void http;
  throw new Error("todo");
}
