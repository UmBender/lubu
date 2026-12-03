import { z } from "zod";
import { ProblemId } from "./config.ts";
import { normalizeSite, SITE_NAMES, type SiteId } from "./sites.ts";

// The message of `lubu commit`: the readable G1 title of the comp plus git
// trailers with the exact data (docs/tasks/T11 Commiter do comp.md,
// ADR-T11-2).

/** Version of the format, written in the `Lubu-Commit` trailer. */
export const COMMIT_FORMAT_VERSION = "1";

export const PLAN_KINDS = ["contest", "question", "list"] as const;

/** A name of the title: one line, without the word that separates its parts. */
const TitleText = z
  .string()
  .regex(/^\S(?:.*\S)?$/, "must be one non-empty line")
  .refine((text) => !/(?:^|\s)from(?:\s|$)/i.test(text), 'cannot contain the word "from"');

export const CommitProblemSchema = z.object({
  id: ProblemId,
  /** The solution, relative to the repository. */
  path: z.string().regex(/^[^\r\n]+$/, "must be one non-empty line"),
});

export const CommitPlanSchema = z
  .object({
    kind: z.enum(PLAN_KINDS),
    virtual: z.boolean(),
    site: TitleText,
    /** The contest, the question or the list item. */
    name: TitleText,
    /** The list, for `kind: list` only. */
    list: TitleText.nullable(),
    contest: ProblemId.nullable(),
    problems: z.array(CommitProblemSchema).min(1),
    link: z
      .string()
      .regex(/^https?:\/\/\S+$/, "must be an http(s) URL")
      .nullable(),
    solvedAt: z.iso.date("must be YYYY-MM-DD"),
  })
  .refine((plan) => !plan.virtual || plan.kind === "contest", {
    path: ["virtual"],
    message: "only a contest can be virtual",
  })
  .refine((plan) => (plan.list === null) === (plan.kind !== "list"), {
    path: ["list"],
    message: "a list, and only a list, has a list name",
  });

export type CommitProblem = z.infer<typeof CommitProblemSchema>;
export type CommitPlan = z.infer<typeof CommitPlanSchema>;
export type PlanKind = CommitPlan["kind"];
export type TitleParts = Pick<CommitPlan, "kind" | "virtual" | "site" | "name" | "list">;

/** Sites whose title name is not the first of `SITE_NAMES`. */
const TITLE_NAMES: Partial<Record<SiteId, string>> = { gempro: "gempro" };

/** The name of a site as titles write it ("CF" → "codeforces"). */
export function canonicalSite(text: string): string {
  const clean = text.trim().toLowerCase();
  if (clean === "cf") return "codeforces";
  const match = normalizeSite(clean);
  // "usaco 2017 silver" keeps its detail.
  if (match === null || match.detail !== "") return clean;
  return TITLE_NAMES[match.site] ?? SITE_NAMES[match.site][0] ?? clean;
}

/** The G1 title, in lowercase. */
export function buildTitle(parts: TitleParts): string {
  const virtual = parts.virtual ? "virtual " : "";
  const type = parts.kind === "contest" ? `${virtual}contest` : "question";
  const list = parts.list === null ? "" : ` from ${parts.list}`;
  return `feat: add ${type} ${`${parts.name}${list} from ${parts.site}`.toLowerCase()}`;
}

/** Title, blank line and trailers; throws on a plan the format cannot hold. */
export function buildCommitMessage(plan: CommitPlan): string {
  const valid = CommitPlanSchema.parse(plan);
  const trailers: [string, string][] = [
    ["Kind", valid.kind],
    ...(valid.contest === null ? [] : [["Contest", valid.contest] as [string, string]]),
    ...valid.problems.map((p): [string, string] => ["Problem", `${p.id} ${p.path}`]),
    ...(valid.link === null ? [] : [["Link", valid.link] as [string, string]]),
    ["Solved-At", valid.solvedAt],
    ["Lubu-Commit", COMMIT_FORMAT_VERSION],
  ];
  const lines = trailers.map(([key, value]) => `${key}: ${value}`);
  return [buildTitle(valid), "", ...lines, ""].join("\n");
}

/** The `Key: value` lines of the last paragraph after the title, as git reads them. */
function trailersOf(message: string): Map<string, string[]> {
  const paragraphs = message.trimEnd().split(/\n[ \t]*\n/);
  const trailers = new Map<string, string[]>();
  if (paragraphs.length < 2) return trailers;
  for (const line of (paragraphs.at(-1) ?? "").split("\n")) {
    const colon = line.indexOf(": ");
    if (colon === -1) continue;
    const key = line.slice(0, colon);
    trailers.set(key, [...(trailers.get(key) ?? []), line.slice(colon + 2)]);
  }
  return trailers;
}

/** The name, list and site of a title written by `buildTitle`, or null. */
function titleParts(title: string, kind: string): TitleParts | null {
  const prefix = kind === "contest" ? /^feat: add (virtual )?contest / : /^feat: add question /;
  const match = prefix.exec(title);
  if (match === null) return null;
  const parts = title.slice(match[0].length).split(" from ");
  if (parts.length !== (kind === "list" ? 3 : 2)) return null;
  return {
    kind: kind as PlanKind,
    virtual: match[1] !== undefined,
    name: parts[0] ?? "",
    list: kind === "list" ? (parts[1] ?? "") : null,
    site: parts.at(-1) ?? "",
  };
}

/** The plan of a message written by `buildCommitMessage`, or null. */
export function parseCommitMessage(message: string): CommitPlan | null {
  const trailers = trailersOf(message);
  const one = (key: string): string | null => trailers.get(key)?.[0] ?? null;
  if (one("Lubu-Commit") !== COMMIT_FORMAT_VERSION) return null;
  const title = titleParts(message.split("\n")[0] ?? "", one("Kind") ?? "");
  if (title === null) return null;
  const result = CommitPlanSchema.safeParse({
    ...title,
    contest: one("Contest"),
    problems: (trailers.get("Problem") ?? []).map((value) => {
      const space = value.indexOf(" ");
      return { id: value.slice(0, space), path: value.slice(space + 1) };
    }),
    link: one("Link"),
    solvedAt: one("Solved-At"),
  });
  return result.success ? result.data : null;
}
