import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    // Room for a slow, busy machine: limits are not what the tests check.
    testTimeout: 60_000,
    // `.only` fails the run instead of silently skipping the rest.
    allowOnly: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Entry point: only wires argv to the program; tested by spawning bin/lubu.js.
      // fetch.ts is the real network, which tests never reach (ADR-T04-1).
      exclude: ["src/**/*.test.ts", "src/cli/main.ts", "src/judges/fetch.ts"],
      reporter: ["text-summary", "text"],
      // Ratchet: raise these when coverage rises, never lower them without an ADR.
      thresholds: {
        "src/core/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
        // Below 100: the agent envelope's odd cases and `?? null` fallbacks; see the T08 and T13 Logs.
        "src/agents/**": { lines: 98, statements: 97, functions: 100, branches: 89 },
        "src/cli/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
        // Below 100: `?? ""` fallbacks forced by noUncheckedIndexedAccess and
        // defensive guards (alias loops, truncated git output); see the T02 Log.
        "src/ingest/**": { lines: 99, statements: 98, functions: 100, branches: 90 },
        // Below 100: `?? null` fallbacks for optional judge fields and guards
        // for answers the recorded fixtures never give; see the T04 Log.
        "src/judges/**": { lines: 99, statements: 98, functions: 100, branches: 86 },
        // Below 100: defensive guards for undated/malformed records and rare
        "src/notes/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
        // Below 100: defensive guards for undated/malformed records and rare
        // tiebreak fallbacks; see the T10 and T12e Logs.
        "src/plan/**": { lines: 99, statements: 97, functions: 100, branches: 88 },
        "src/review/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
        // Below 100: `?? 0` fallbacks forced by noUncheckedIndexedAccess and
        // ties the data never produce; see the T09 Log.
        "src/skills/**": { lines: 100, statements: 99, functions: 100, branches: 89 },
        "src/store/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
        "src/taxonomy/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
      },
    },
  },
});
