import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseContest } from "./contest-session.ts";
import { ProblemId } from "./config.ts";

const name = fc
  .array(fc.constantFrom("Treino", "sábado", "open", "cup", "2026", "#3", "div.2", "ICPC"), {
    minLength: 1,
    maxLength: 4,
  })
  .map((words) => words.join(" "));
const site = fc.option(fc.constantFrom("gempro", "vjudge", "obi", "codeforces", "atcoder"), {
  nil: undefined,
});

describe("contest argument properties", () => {
  it("any contest name gives a contest id of its site that reads back the same", () => {
    fc.assert(
      fc.property(name, site, (text, where) => {
        const spec = parseContest(text, where);

        expect(ProblemId.safeParse(spec.id).success).toBe(true);
        expect(spec.id.startsWith(`${spec.site}:`)).toBe(true);
        expect(parseContest(spec.name).id).toBe(spec.id);
        expect(parseContest(spec.id).id).toBe(spec.id);
      }),
    );
  });
});
