import { join } from "node:path";

/** Environment variables, as `process.env` gives them. */
export type Env = Readonly<Record<string, string | undefined>>;

/**
 * The folder of lubu's data (ADR-T03-2): `LUBU_HOME` (relative to `cwd`),
 * else `$XDG_DATA_HOME/lubu` when absolute, else `$HOME/.local/share/lubu`.
 */
export function resolveDataDir(env: Env, cwd: string): string {
  void env;
  void cwd;
  throw new Error("todo");
}

export interface DataPaths {
  root: string;
  db: string;
  code: string;
  cache: string;
}

/** What lives inside the data folder. */
export function dataPaths(root: string): DataPaths {
  return { root, db: join(root, "lubu.db"), code: join(root, "code"), cache: join(root, "cache") };
}
