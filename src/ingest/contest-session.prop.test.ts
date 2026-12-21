import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CONTEST_URL_FIXTURES } from "../../tests/fixtures/capture.ts";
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

const numericCode = fc.integer({ min: 1, max: 999_999 }).map(String);
const alphaCode = fc
  .tuple(
    fc.constantFrom("abc", "arc", "start", "dsamonday", "ccc", "naq", "wf", "pratica-"),
    fc.integer({ min: 1, max: 9999 }),
    fc.constantFrom("", "a", "b", "s", "-div2"),
  )
  .map(([prefix, num, tail]) => `${prefix}${num}${tail}`);
const urlSuffix = fc.constantFrom("", "/", "?tab=problems", "#standings", "/?lang=en#top");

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

  it("any supported site contest URL yields a valid round-trippable contest id", () => {
    const contestUrl = fc
      .constantFrom(...CONTEST_URL_FIXTURES)
      .chain((fixture) =>
        fc
          .tuple(fixture.numericOnly === true ? numericCode : alphaCode, urlSuffix)
          .map(([code, suffix]) => ({ site: fixture.site, url: fixture.build(code, suffix) })),
      );

    fc.assert(
      fc.property(contestUrl, ({ site: expectedSite, url }) => {
        const spec = parseContest(url);

        expect(ProblemId.safeParse(spec.id).success).toBe(true);
        expect(spec.site).toBe(expectedSite);
        expect(spec.id.startsWith(`${spec.site}:`)).toBe(true);
        expect(spec.url).toBe(url);
        expect(parseContest(spec.id).id).toBe(spec.id);
      }),
    );
  });
});
