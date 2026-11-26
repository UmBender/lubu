import { describe, expect, it } from "vitest";
import { fixtureJson } from "../../tests/fixtures/judges.ts";
import {
  atcoderDifficulty,
  matchCfRound,
  normalizeName,
  parseCfContestName,
  sameTitle,
} from "./names.ts";

const CONTESTS = (
  fixtureJson("codeforces/contest.list.json") as { result: { id: number; name: string }[] }
).result;

function match(contestName: string, division: string | null = null) {
  return matchCfRound({ contestName, division }, CONTESTS);
}

describe("judge names", () => {
  it("normalize name lowercases, drops apostrophes and punctuation", () => {
    // Act and Assert
    expect(normalizeName("Doremy's IQ")).toBe("doremys iq");
    expect(normalizeName("  Ehab and Prefix MEXs ")).toBe("ehab and prefix mexs");
    expect(normalizeName("Goodbye, Banker Life")).toBe("goodbye banker life");
    expect(normalizeName("K-th Highest_Score")).toBe("k th highest score");
    expect(normalizeName("Prüfer Code")).toBe("prüfer code");
  });

  it("cf contest name parse reads series, number and division", () => {
    // Act and Assert
    expect(parseCfContestName("Codeforces Round 1040 (Div. 2)")).toMatchObject({
      keys: [{ series: "codeforces", number: 1040 }],
      division: "2",
    });
    expect(parseCfContestName("Educational Codeforces Round 182 (Rated for Div. 2)")).toMatchObject(
      {
        keys: [{ series: "educational", number: 182 }],
        division: "2",
      },
    );
    expect(
      parseCfContestName("Atto Round 1 (Codeforces Round 1041, Div. 1 + Div. 2)"),
    ).toMatchObject({
      keys: [
        { series: "atto", number: 1 },
        { series: "codeforces", number: 1041 },
      ],
      division: "1+2",
    });
    expect(parseCfContestName("Codeforces Round #839 (Div. 3)").keys).toEqual([
      { series: "codeforces", number: 839 },
    ]);
    expect(parseCfContestName("Codeforces Beta Round #5").keys).toEqual([
      { series: "codeforces", number: 5 },
    ]);
    expect(parseCfContestName("Good Bye 2025")).toMatchObject({ keys: [], division: null });
  });

  it("cf round match given a plain round with division finds it", () => {
    expect(match("codeforces round 1042 div.3", "3")).toEqual({ contestId: 2131, reason: null });
    expect(match("codeforces round 1065 div.3", "3")).toEqual({ contestId: 2171, reason: null });
    expect(match("round 1062 div.4", "4")).toEqual({ contestId: 2167, reason: null });
  });

  it("cf round match given a round inside another series name finds it", () => {
    expect(match("codeforces round 1041 div.1+div.2", "1+2")).toEqual({
      contestId: 2127,
      reason: null,
    });
    expect(match("neowise labs contest 1 round 1018 div.1+2", "1+2")).toEqual({
      contestId: 2096,
      reason: null,
    });
  });

  it("cf round match given a bare number finds the codeforces round", () => {
    expect(match("1002")).toEqual({ contestId: 2059, reason: null });
  });

  it("cf round match given the division separates div 1 and div 2", () => {
    expect(match("codeforces round 1040 div.2", "2")).toEqual({ contestId: 2130, reason: null });
    expect(match("codeforces round 1040 div.1", "1")).toEqual({ contestId: 2129, reason: null });
  });

  it("cf round match given two divisions and none written is ambiguous", () => {
    // Act
    const result = match("codeforces round 1040");

    // Assert
    expect(result.contestId).toBeNull();
    expect(result.reason).toMatch(/2 contests/);
  });

  it("cf round match given educational, typo or short form finds it", () => {
    expect(match("educational codeforces round 182 div.2", "2")).toEqual({
      contestId: 2144,
      reason: null,
    });
    expect(match("educatinal codeforces round 182 div.2", "2")).toEqual({
      contestId: 2144,
      reason: null,
    });
    expect(match("educational round 182")).toEqual({ contestId: 2144, reason: null });
  });

  it("cf round match given a global or named series finds it", () => {
    expect(match("codeforces global round 29")).toEqual({ contestId: 2147, reason: null });
    expect(match("pinely round 5 div.1 + div.2", "1+2")).toEqual({
      contestId: 2161,
      reason: null,
    });
  });

  it("cf round match given a name without number matches all its words", () => {
    expect(match("good bye 2025")).toEqual({ contestId: 2178, reason: null });
    expect(match("hello 2026")).toEqual({ contestId: 2183, reason: null });
  });

  it("cf round match given an unknown round returns the reason", () => {
    // Act
    const missing = match("codeforces round 9999 div.2", "2");
    const words = match("first contest");

    // Assert
    expect(missing.contestId).toBeNull();
    expect(missing.reason).toMatch(/no contest/);
    expect(words.contestId).toBeNull();
    expect(words.reason).toMatch(/no contest/);
  });

  it("atcoder difficulty keeps high values and lifts low ones above zero", () => {
    // Act and Assert
    expect(atcoderDifficulty(602)).toBe(602);
    expect(atcoderDifficulty(400)).toBe(400);
    expect(atcoderDifficulty(-256)).toBe(78);
    expect(atcoderDifficulty(-1081)).toBe(10);
    expect(atcoderDifficulty(-100_000)).toBe(1);
  });

  it("same title ignores contest, case and punctuation and accepts educational for educacional", () => {
    // Act and Assert
    expect(sameTitle("training contest 19", "Training Contest 19")).toBe(true);
    expect(sameTitle("contest de prática 3", "Contest de Prática 3")).toBe(true);
    expect(sameTitle("gempro educational contest 1", "GEMPRO Educacional 1")).toBe(true);
    expect(sameTitle("GEMPRO Contest 1", "GEMPRO Contest 1")).toBe(true);
    expect(sameTitle("tem que saber - bfs", "Tem Que Saber - BFS")).toBe(true);
    expect(sameTitle("training contest 1", "Training Contest 19")).toBe(false);
    expect(sameTitle("training contest 1", "Training Contest 10")).toBe(false);
    expect(sameTitle("gempro contest 5", "GEMPRO Contest 1")).toBe(false);
    expect(sameTitle("contest", "Contest de Prática")).toBe(false);
  });
});
