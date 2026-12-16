import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CommanderError } from "commander";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  seedAttempt,
  seedProblem,
  SEED_STAMP,
  tempDir,
} from "../../tests/fixtures/capture.ts";
import { manualClock } from "../core/clock.ts";
import { SITE_IDS } from "../ingest/sites.ts";
import { migrateToLatest, openDatabase } from "../store/db.ts";
import { LOOKUP_METHODS, type Database, type LookupMethod } from "../store/schema.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

afterEach(cleanup);

interface Pending {
  id: string;
  site?: string | null;
  method?: LookupMethod;
  contestName?: string;
  division?: string;
  idx?: string;
  name?: string;
  refs?: string[];
}

async function seedPending(db: Kysely<Database>, pending: Pending): Promise<void> {
  await seedProblem(db, pending.id);
  await db
    .insertInto("problem_lookup")
    .values({
      problem_id: pending.id,
      source: "comp",
      site: pending.site === undefined ? "cf" : pending.site,
      method: pending.method ?? "cf-round",
      contest_name: pending.contestName ?? null,
      division: pending.division ?? null,
      idx: pending.idx ?? null,
      name: pending.name ?? null,
      created_at: SEED_STAMP,
    })
    .execute();
  for (const ref of pending.refs ?? []) {
    await seedAttempt(db, { problem: pending.id, origin: "comp", sourceRef: ref });
  }
}

/** A temporary data folder holding a database with these pending problems. */
async function home(pendings: Pending[]): Promise<string> {
  const dir = tempDir("lubu-fix-cli-");
  const db = openDatabase(join(dir, "lubu.db"));
  await migrateToLatest(db);
  for (const pending of pendings) await seedPending(db, pending);
  await db.destroy();
  return dir;
}

async function lubu(dir: string, args: string[]) {
  const io = { out: "", err: "" };
  const offline = () => Promise.reject(new Error("fix must work offline"));
  const deps: ProgramDeps = {
    clock: manualClock(Date.parse(SEED_STAMP)),
    env: { LUBU_HOME: dir },
    cwd: dir,
    judgeGet: offline,
    sleep: offline,
    runner: { agent: "agy", run: offline },
  };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, deps);
  let code = 0;
  try {
    await program.parseAsync(args, { from: "user" });
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    code = error.exitCode;
  }
  return { ...io, code };
}

describe("lubu fix list", () => {
  it("fix list prints each pending problem with its lookup fields and source refs", async () => {
    // Arrange
    const dir = await home([
      {
        id: "local:round-189-b",
        site: "cf",
        method: "cf-round",
        contestName: "Codeforces Round 189",
        division: "2",
        idx: "B",
        name: "Water",
        refs: ["189/b.cpp", "189/b2.cpp"],
      },
      { id: "local:oldies", site: "cses", method: "cses-name", name: "Weird Algorithm" },
    ]);

    // Act
    const res = await lubu(dir, ["fix", "list"]);

    // Assert
    expect(res.err).toBe("");
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      [
        'local:round-189-b  cf cf-round  contest "Codeforces Round 189" div 2  letter B  name "Water"',
        "    189/b.cpp",
        "    189/b2.cpp",
        'local:oldies  cses cses-name  name "Weird Algorithm"',
        "total: 2",
        "  cf cf-round: 1",
        "  cses cses-name: 1",
        "",
      ].join("\n"),
    );
  });

  it("fix list leaves out the fields a lookup does not have", async () => {
    // Arrange
    const dir = await home([
      { id: "local:bare", site: null, method: "manual" },
      { id: "local:div", site: "cf", method: "contest-name", division: "3" },
    ]);

    // Act
    const res = await lubu(dir, ["fix", "list"]);

    // Assert
    expect(res.out).toBe(
      [
        "local:div  cf contest-name  div 3",
        "local:bare  - manual",
        "total: 2",
        "  cf contest-name: 1",
        "  - manual: 1",
        "",
      ].join("\n"),
    );
  });

  it("fix list orders by site, method and id", async () => {
    // Arrange
    const dir = await home([
      { id: "local:z", site: "cses", method: "cses-name" },
      { id: "local:b", site: "cf", method: "cf-round" },
      { id: "local:a", site: "cf", method: "cf-round" },
    ]);

    // Act
    const res = await lubu(dir, ["fix", "list"]);

    // Assert
    const ids = res.out.split("\n").filter((l) => l.startsWith("local:"));
    expect(ids.map((l) => l.split("  ")[0])).toEqual(["local:a", "local:b", "local:z"]);
  });

  it("fix list --site and --method filter the list and the totals", async () => {
    // Arrange
    const dir = await home([
      { id: "local:a", site: "cf", method: "cf-round" },
      { id: "local:b", site: "cf", method: "contest-name" },
      { id: "local:c", site: "cses", method: "cses-name" },
    ]);

    // Act
    const bySite = await lubu(dir, ["fix", "list", "--site", "cf"]);
    const byMethod = await lubu(dir, ["fix", "list", "--method", "cses-name"]);
    const both = await lubu(dir, ["fix", "list", "--site", "cf", "--method", "contest-name"]);

    // Assert
    expect(bySite.out).toBe(
      "local:a  cf cf-round\nlocal:b  cf contest-name\ntotal: 2\n  cf cf-round: 1\n  cf contest-name: 1\n",
    );
    expect(byMethod.out).toBe("local:c  cses cses-name\ntotal: 1\n  cses cses-name: 1\n");
    expect(both.out).toBe("local:b  cf contest-name\ntotal: 1\n  cf contest-name: 1\n");
  });

  it("fix list given an unknown site fails and lists the valid sites", async () => {
    // Arrange
    const dir = await home([{ id: "local:a" }]);

    // Act
    const res = await lubu(dir, ["fix", "list", "--site", "nope"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.out).toBe("");
    for (const site of SITE_IDS) expect(res.err).toContain(site);
    expect(res.err).toContain("nope");
  });

  it("fix list given an unknown method fails and lists the valid methods", async () => {
    // Arrange
    const dir = await home([{ id: "local:a" }]);

    // Act
    const res = await lubu(dir, ["fix", "list", "--method", "nope"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.out).toBe("");
    for (const method of LOOKUP_METHODS) expect(res.err).toContain(method);
  });

  it("fix list given an unknown value does not open the database", async () => {
    // Arrange
    const dir = tempDir("lubu-fix-cli-");

    // Act
    const res = await lubu(dir, ["fix", "list", "--site", "nope"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(existsSync(join(dir, "lubu.db"))).toBe(false);
  });

  it("fix list given no pending problem says so and exits zero", async () => {
    // Arrange: a local problem without a lookup row is really local
    const dir = await home([]);
    const db = openDatabase(join(dir, "lubu.db"));
    await seedProblem(db, "local:really-local");
    await db.destroy();

    // Act
    const res = await lubu(dir, ["fix", "list"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.err).toBe("");
    expect(res.out).toBe("no provisional problems waiting for an identity\n");
  });

  it("fix list given a filter that matches nothing says so and exits zero", async () => {
    // Arrange
    const dir = await home([{ id: "local:a", site: "cf" }]);

    // Act
    const res = await lubu(dir, ["fix", "list", "--site", "atcoder"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toBe("no provisional problems waiting for an identity\n");
  });

  it("fix list given a data folder that is a file fails with a message and exits non-zero", async () => {
    // Arrange
    const dir = tempDir("lubu-fix-cli-");
    const file = join(dir, "not-a-folder");
    writeFileSync(file, "x");

    // Act
    const res = await lubu(file, ["fix", "list"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.out).toBe("");
    expect(res.err).toContain("not-a-folder");
  });

  it("fix list writes nothing to the database", async () => {
    // Arrange
    const dir = await home([{ id: "local:a", refs: ["a.cpp"] }]);
    const snapshot = async () => {
      const db = openDatabase(join(dir, "lubu.db"));
      const rows = {
        problems: await db.selectFrom("problem").selectAll().execute(),
        lookups: await db.selectFrom("problem_lookup").selectAll().execute(),
        attempts: await db.selectFrom("attempt").selectAll().execute(),
        aliases: await db.selectFrom("problem_alias").selectAll().execute(),
      };
      await db.destroy();
      return rows;
    };
    const before = await snapshot();

    // Act
    await lubu(dir, ["fix", "list"]);
    await lubu(dir, ["fix", "list", "--method", "manual"]);

    // Assert
    expect(await snapshot()).toEqual(before);
  });
});

/** What a resolution can change, read from the data folder. */
async function resolveState(dir: string) {
  const db = openDatabase(join(dir, "lubu.db"));
  const rows = {
    problems: await db.selectFrom("problem").selectAll().orderBy("id").execute(),
    lookups: await db.selectFrom("problem_lookup").selectAll().execute(),
    attempts: await db.selectFrom("attempt").selectAll().orderBy("id").execute(),
    aliases: await db.selectFrom("problem_alias").selectAll().execute(),
  };
  await db.destroy();
  return rows;
}

/** A data folder with one pending problem that has two attempts, and `cf:1A`. */
async function resolveHome(withTarget = true): Promise<string> {
  const dir = await home([{ id: "local:round-1-a", refs: ["1/a.cpp", "1/a2.cpp"] }]);
  if (withTarget) {
    const db = openDatabase(join(dir, "lubu.db"));
    await seedProblem(db, "cf:1A");
    await db.destroy();
  }
  return dir;
}

describe("lubu fix resolve", () => {
  it("fix resolve moves the problem and says what it did in the past tense", async () => {
    // Arrange
    const dir = await resolveHome();

    // Act
    const res = await lubu(dir, ["fix", "resolve", "local:round-1-a", "cf:1A"]);

    // Assert
    expect(res.err).toBe("");
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      [
        "resolved local:round-1-a -> cf:1A",
        "  attempts: 2 moved, 0 merged into copies the target already has",
        "  labels: 0 moved, 0 already on the target",
        "  plan items: 0 moved",
        "  aliases: 0 moved",
        "",
      ].join("\n"),
    );
    const state = await resolveState(dir);
    expect(state.attempts.map((a) => a.problem_id)).toEqual(["cf:1A", "cf:1A"]);
    expect(state.aliases.map((a) => [a.alias, a.problem_id, a.source])).toEqual([
      ["local:round-1-a", "cf:1A", "lubu-fix"],
    ]);
  });

  it("fix list after fix resolve no longer lists the problem", async () => {
    // Arrange
    const dir = await resolveHome();

    // Act
    await lubu(dir, ["fix", "resolve", "local:round-1-a", "cf:1A"]);
    const res = await lubu(dir, ["fix", "list"]);

    // Assert
    expect(res.out).toBe("no provisional problems waiting for an identity\n");
  });

  it("fix resolve given a target missing from the database says it created it", async () => {
    // Arrange
    const dir = await resolveHome(false);

    // Act
    const res = await lubu(dir, ["fix", "resolve", "local:round-1-a", "cf:1A"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out.split("\n")[1]).toBe(
      "  created cf:1A with the data of its id (lubu sync judges fills the rest)",
    );
    const state = await resolveState(dir);
    expect(state.problems.map((p) => p.id)).toEqual(["cf:1A"]);
  });

  it("fix resolve given a target in the catalog says it created it from the catalog", async () => {
    // Arrange
    const dir = await resolveHome(false);
    const db = openDatabase(join(dir, "lubu.db"));
    await db
      .insertInto("catalog_problem")
      .values({
        site: "cf",
        code: "1A",
        contest_id: null,
        idx: "A",
        name: "Water",
        updated_at: SEED_STAMP,
      })
      .execute();
    await db.destroy();

    // Act
    const res = await lubu(dir, ["fix", "resolve", "local:round-1-a", "cf:1A"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out.split("\n")[1]).toBe("  created cf:1A from the catalog");
  });

  it("fix resolve --dry-run says what would happen and writes nothing", async () => {
    // Arrange
    const dir = await resolveHome(false);
    const before = await resolveState(dir);

    // Act
    const res = await lubu(dir, ["fix", "resolve", "local:round-1-a", "cf:1A", "--dry-run"]);

    // Assert
    expect(res.err).toBe("");
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      [
        "would resolve local:round-1-a -> cf:1A",
        "  would create cf:1A with the data of its id (lubu sync judges fills the rest)",
        "  attempts: 2 would move, 0 would merge into copies the target already has",
        "  labels: 0 would move, 0 already on the target",
        "  plan items: 0 would move",
        "  aliases: 0 would move",
        "dry run: nothing was written",
        "",
      ].join("\n"),
    );
    expect(await resolveState(dir)).toEqual(before);
  });

  it.each([
    ["cf:1A", "cf:2B", "must start with local:"],
    ["local:missing", "cf:1A", "no such problem"],
    ["local:round-1-a", "local:other", "provisional"],
    ["local:round-1-a", "nonsense", "invalid target"],
  ])(
    "fix resolve given a refused id (%s, %s) exits non-zero with the reason and changes nothing",
    async (local, target, reason) => {
      // Arrange
      const dir = await resolveHome();
      const before = await resolveState(dir);

      // Act
      const res = await lubu(dir, ["fix", "resolve", local, target]);

      // Assert
      expect(res.code).not.toBe(0);
      expect(res.out).toBe("");
      expect(res.err).toContain(reason);
      expect(await resolveState(dir)).toEqual(before);
    },
  );

  it("fix resolve given an already resolved provisional names the problem it became", async () => {
    // Arrange
    const dir = await resolveHome();
    await lubu(dir, ["fix", "resolve", "local:round-1-a", "cf:1A"]);

    // Act
    const res = await lubu(dir, ["fix", "resolve", "local:round-1-a", "cf:2B"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("already resolved");
    expect(res.err).toContain("cf:1A");
  });

  it("fix resolve given a data folder that is a file fails with the reason", async () => {
    // Arrange
    const dir = tempDir("lubu-fix-cli-");
    const file = join(dir, "not-a-folder");
    writeFileSync(file, "");

    // Act
    const res = await lubu(file, ["fix", "resolve", "local:a", "cf:1A"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("not-a-folder");
  });
});
