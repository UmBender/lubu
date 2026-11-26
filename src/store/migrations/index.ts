import type { Migration } from "kysely/migration";
import { initial } from "./0001-initial.ts";
import { problemLookup } from "./0002-problem-lookup.ts";

/** Every migration, in order. Names never change once released. */
export const MIGRATIONS: Record<string, Migration> = {
  "0001-initial": initial,
  "0002-problem-lookup": problemLookup,
};
