import { z } from "zod";
import { ProblemId } from "./config.ts";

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

/** The name of a site as titles write it ("CF" → "codeforces"). */
export function canonicalSite(_text: string): string {
  throw new Error("todo");
}

/** The G1 title, in lowercase. */
export function buildTitle(_parts: TitleParts): string {
  throw new Error("todo");
}

/** Title, blank line and trailers; throws on a plan the format cannot hold. */
export function buildCommitMessage(_plan: CommitPlan): string {
  throw new Error("todo");
}

/** The plan of a message written by `buildCommitMessage`, or null. */
export function parseCommitMessage(_message: string): CommitPlan | null {
  throw new Error("todo");
}
