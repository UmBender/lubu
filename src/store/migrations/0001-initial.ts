import type { Migration } from "kysely/migration";

/** Initial schema (ADR-T03-2). */
export const initial: Migration = {
  up: () => Promise.reject(new Error("todo")),
  down: () => Promise.reject(new Error("todo")),
};
