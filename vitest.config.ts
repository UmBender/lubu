import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    // Room for a slow, busy machine: limits are not what the tests check.
    testTimeout: 20_000,
    // `.only` fails the run instead of silently skipping the rest.
    allowOnly: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Entry point: only wires argv to the program; tested by spawning bin/lubu.js.
      exclude: ["src/**/*.test.ts", "src/cli/main.ts"],
      reporter: ["text-summary", "text"],
      // Ratchet: raise these when coverage rises, never lower them without an ADR.
      thresholds: {
        "src/core/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
        "src/cli/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
        // Below 100: `?? ""` fallbacks forced by noUncheckedIndexedAccess and
        // defensive guards (alias loops, truncated git output); see the T02 Log.
        "src/ingest/**": { lines: 98, statements: 97, functions: 100, branches: 84 },
        "src/store/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
        "src/taxonomy/**": { lines: 100, statements: 100, functions: 100, branches: 100 },
      },
    },
  },
});
