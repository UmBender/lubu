import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fixedClock } from "../../core/clock.ts";
import { seededRng } from "../../core/rng.ts";
import type { Program } from "./programs.ts";
import { MAX_SIZE, MAX_TESTS, runStress } from "./stress-run.ts";

const program = (play: (args: readonly string[], stdin: string) => string): Program => ({
  run: (args, stdin) =>
    Promise.resolve({
      code: 0,
      stdout: play(args, stdin),
      stderr: "",
      truncated: false,
      timedOut: false,
      timeMs: 1,
    }),
});

interface Case {
  seed: number;
  size: number;
}

/** Runs the loop with a solution that is wrong exactly on the given cases. */
async function stress(seed: number, maxTests: number, fails: (c: Case) => boolean) {
  const cases: Case[] = [];
  const parse = (text: string): Case => {
    const [s, size] = text.split(" ").map(Number);
    return { seed: s ?? NaN, size: size ?? NaN };
  };
  const run = await runStress({
    generator: program((args) => {
      const text = args.join(" ");
      cases.push(parse(text));
      return text;
    }),
    brute: program(() => "right"),
    solution: program((_args, stdin) => (fails(parse(stdin)) ? "wrong" : "right")),
    uniqueOutput: true,
    maxTests,
    samples: [],
    rng: seededRng(seed),
    clock: fixedClock(0),
  });
  if (run.status !== "done") throw new Error(run.error);
  return { run, cases };
}

const seeds = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const few = fc.integer({ min: 1, max: 60 });

describe("stress loop properties", () => {
  it("stress loop given the same seed runs the same cases", async () => {
    await fc.assert(
      fc.asyncProperty(seeds, few, fc.integer({ min: 2, max: 50 }), async (seed, tests, k) => {
        const fails = (c: Case) => c.seed % k === 0;
        expect(await stress(seed, tests, fails)).toEqual(await stress(seed, tests, fails));
      }),
    );
  });

  it("stress loop stops at the first failing case, the smallest size tried that fails", async () => {
    await fc.assert(
      fc.asyncProperty(
        seeds,
        few,
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: MAX_SIZE + 1 }),
        async (seed, tests, k, from) => {
          // Arrange
          const fails = (c: Case) => c.size >= from && c.seed % k === 0;

          // Act: every case, and then the loop that may stop.
          const all = (await stress(seed, tests, () => false)).cases;
          const { run, cases } = await stress(seed, tests, fails);

          // Assert
          const first = all.findIndex(fails);
          expect(cases).toEqual(first === -1 ? all : all.slice(0, first + 1));
          expect(run.tests).toBe(cases.length);
          if (first === -1) expect(run.counterexample).toBeNull();
          else {
            expect(run.counterexample).toMatchObject({ ...all[first] });
            const failing = all.filter(fails).map((c) => c.size);
            expect(run.counterexample?.size).toBe(Math.min(...failing));
          }
        },
      ),
    );
  });

  it("stress loop never runs more cases than asked nor than the cap", async () => {
    const asked = fc.oneof(
      { weight: 19, arbitrary: few },
      { weight: 1, arbitrary: fc.integer({ min: MAX_TESTS - 2, max: MAX_TESTS + 20 }) },
    );
    await fc.assert(
      fc.asyncProperty(seeds, asked, async (seed, tests) => {
        const { cases } = await stress(seed, tests, () => false);
        expect(cases).toHaveLength(Math.min(tests, MAX_TESTS));
        expect(cases[0]?.size).toBe(1);
        expect(cases.every((c) => c.size <= MAX_SIZE)).toBe(true);
      }),
    );
  });
});
