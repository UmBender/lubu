import type { HttpGet, Sleep } from "./http.ts";

// The real network, wired only by src/cli/main.ts. Tests use recorded
// fixtures instead (tests/fixtures/judges.ts), so this file is outside the
// coverage, like main.ts (ADR-T04-1).

/** A GET with Node's fetch and a timeout. */
export const fetchGet: HttpGet = () => Promise.reject(new Error("todo"));

/** A real wait. */
export const realSleep: Sleep = () => Promise.reject(new Error("todo"));
