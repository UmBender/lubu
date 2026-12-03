import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { inferProblem, problemFromText, type ProblemContext } from "./capture-problem.ts";
import { problemFor } from "./committer.ts";
import { ProblemId } from "./config.ts";

const letter = fc.constantFrom("a", "b", "c", "d", "e", "f1");
const word = fc.constantFrom("training", "treino", "seletiva", "open", "cup", "beginner");
const number = fc.integer({ min: 1, max: 999 });
const site = fc.constantFrom("gempro", "codeforces", "atcoder", "vjudge", "codechef");

function context(path: string, name: string, contestId: string): ProblemContext {
  return {
    compPath: path,
    file: `/work/comp/${path}`,
    readmeUrl: null,
    contest: {
      participationId: 1,
      contestId,
      name,
      mode: "live",
      startedAt: "2026-12-03T12:00:00.000Z",
    },
    known: new Map(),
    previous: null,
  };
}

describe("capture problem properties", () => {
  it("submit in a free named contest gives the id lubu commit gives the same file", () => {
    fc.assert(
      fc.property(site, word, number, letter, (where, w, n, l) => {
        const name = `${w} ${n}`;
        const path = `contest/189/${l}.cpp`;
        const full = `${where} ${name}`;

        const found = inferProblem(context(path, full, `local:${where}-${w}-${n}`));
        const committed = problemFor({
          kind: "contest",
          virtual: false,
          site: where,
          name,
          list: null,
          contest: null,
          path,
          readmeUrl: null,
        });

        expect(found?.identity.problemId).toBe(committed.id);
      }),
    );
  });

  it("every inferred id is a problem id and reading it back keeps it", () => {
    fc.assert(
      fc.property(word, number, letter, (w, n, l) => {
        const found = inferProblem(context(`contest/1/${l}.cpp`, `${w} ${n}`, `local:${w}-${n}`));
        const id = found?.identity.problemId ?? "";

        expect(ProblemId.safeParse(id).success).toBe(true);
        expect(problemFromText(id, context(`contest/1/${l}.cpp`, w, `local:${w}`)).problemId).toBe(
          id,
        );
      }),
    );
  });
});
