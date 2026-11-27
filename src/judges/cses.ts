import { load } from "cheerio";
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
  const $ = load(html);
  const tasks: CsesTask[] = [];
  $("h2").each((_, heading) => {
    const category = $(heading).text().trim();
    const list = $(heading).nextAll("ul.task-list").first();
    list.find("li.task > a").each((_, link) => {
      const match = /\/problemset\/task\/(\d+)/.exec($(link).attr("href") ?? "");
      if (match?.[1] === undefined) return;
      tasks.push({ code: match[1], name: $(link).text().trim(), category });
    });
  });
  return tasks;
}

/** Task code → how many users solved it (the first number of its detail). */
export function parseCsesSolvers(_html: string): Map<string, number> {
  throw new Error("todo");
}

export interface CsesCatalog {
  tasks: CsesTask[];
  solvers: Map<string, number>;
}

export interface CsesApi {
  tasks(): Promise<CsesTask[]>;
  catalog(): Promise<CsesCatalog>;
}

export function csesApi(http: JudgeHttp): CsesApi {
  return {
    tasks: async () => {
      const tasks = parseCsesList(await http.getText(CSES_LIST_URL));
      if (tasks.length === 0) throw new Error("cses: the problem set page has no tasks");
      return tasks;
    },
    catalog: () => {
      throw new Error("todo");
    },
  };
}
