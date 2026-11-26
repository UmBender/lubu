import { join } from "node:path";
import { z } from "zod";

// The user's own settings, outside git: `<data dir>/config.yaml` (T04).

export const UserConfigSchema = z.object({
  handles: z
    .object({
      codeforces: z.string().min(1).optional(),
      atcoder: z.string().min(1).optional(),
    })
    .default({}),
});
export type UserConfig = z.infer<typeof UserConfigSchema>;

export function configPath(dataDir: string): string {
  return join(dataDir, "config.yaml");
}

/** The config file; a missing or empty file is an empty config. */
export function loadUserConfig(dataDir: string): UserConfig {
  void dataDir;
  throw new Error("todo");
}
