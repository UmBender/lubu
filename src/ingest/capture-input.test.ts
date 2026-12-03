import { describe, expect, it } from "vitest";
import {
  ATCODER_SUBMISSION_URL,
  CF_MY_SUBMISSIONS_URL,
  CF_PROBLEMSET_SUBMISSION_URL,
  CF_SUBMISSION_URL,
  GEMPRO_SUBMISSION_URL,
  OTHER_URL,
} from "../../tests/fixtures/capture.ts";
import {
  parseDetails,
  parseMemoryKb,
  parseSubmissionRef,
  parseTestNumber,
  parseTimeMs,
  parseVerdict,
} from "./capture-input.ts";

describe("capture input", () => {
  it.each<[string, string]>([
    ["ac", "AC"],
    ["WA", "WA"],
    ["Tle", "TLE"],
    ["mle", "MLE"],
    ["re", "RE"],
    ["ce", "CE"],
    ["pe", "PE"],
    ["unknown", "UNKNOWN"],
  ])("verdict parser given %s returns %s", (text, expected) => {
    expect(parseVerdict(text)).toBe(expected);
  });

  it("verdict parser given another word throws listing the verdicts", () => {
    expect(() => parseVerdict("accepted")).toThrow("AC, WA, TLE, MLE, RE, CE, PE, UNKNOWN");
  });

  it.each<[string, number]>([
    ["46", 46],
    ["46ms", 46],
    ["1.5s", 1500],
    ["2s", 2000],
    ["0", 0],
  ])("time parser given %s returns %i ms", (text, expected) => {
    expect(parseTimeMs(text)).toBe(expected);
  });

  it.each<[string, number]>([
    ["256", 256],
    ["256kb", 256],
    ["256MB", 262144],
    ["1.5mb", 1536],
  ])("memory parser given %s returns %i KB", (text, expected) => {
    expect(parseMemoryKb(text)).toBe(expected);
  });

  it.each(["", "-1", "fast", "1h", "1,5s"])("time and memory parsers reject %o", (text) => {
    expect(() => parseTimeMs(text)).toThrow("--time");
    expect(() => parseMemoryKb(text)).toThrow("--memory");
  });

  it.each(["0", "-3", "two", "1.5"])("test number parser rejects %o", (text) => {
    expect(() => parseTestNumber(text)).toThrow("--test");
  });

  it.each<[string, string]>([
    ["345678901", "345678901"],
    ["b93a943b-4e29-418a-a679-e39f6b368259", "b93a943b-4e29-418a-a679-e39f6b368259"],
    [CF_SUBMISSION_URL, "345678901"],
    [CF_PROBLEMSET_SUBMISSION_URL, "345678902"],
    [ATCODER_SUBMISSION_URL, "61234567"],
    [GEMPRO_SUBMISSION_URL, "b93a943b-4e29-418a-a679-e39f6b368259"],
  ])("submission parser given %s returns the id %s", (text, expected) => {
    expect(parseSubmissionRef(text)).toBe(expected);
  });

  it.each(["", "two words", CF_MY_SUBMISSIONS_URL, OTHER_URL])(
    "submission parser rejects %o",
    (text) => {
      expect(() => parseSubmissionRef(text)).toThrow("--submission");
    },
  );

  it("details given no flags are all empty", () => {
    expect(parseDetails({})).toEqual({
      failedTest: null,
      timeMs: null,
      memoryKb: null,
      message: null,
      note: null,
      externalId: null,
    });
  });

  it("details given every flag parse each one", () => {
    expect(
      parseDetails({
        test: "3",
        time: "1s",
        memory: "2mb",
        msg: "wrong answer 1st number",
        note: "n=1",
        submission: CF_SUBMISSION_URL,
      }),
    ).toEqual({
      failedTest: 3,
      timeMs: 1000,
      memoryKb: 2048,
      message: "wrong answer 1st number",
      note: "n=1",
      externalId: "345678901",
    });
  });

  it("details given an empty note or message keep nothing", () => {
    expect(parseDetails({ note: "  ", msg: "" })).toMatchObject({ note: null, message: null });
  });
});
