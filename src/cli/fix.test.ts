import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CommanderError } from "commander";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  seedAgentRun,
  seedAttempt,
  seedProblem,
  SEED_STAMP,
  tempDir,
} from "../../tests/fixtures/capture.ts";
import { manualClock } from "../core/clock.ts";
import { OVERRIDES_PATH, parseOverrides } from "../ingest/config.ts";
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

const OVERRIDES_HEAD = "# kept\nversion: 1\n\noverrides:\n";

/** A temporary overrides file with this text; returns its path. */
function overridesIn(text = OVERRIDES_HEAD): string {
  const file = join(tempDir("lubu-fix-overrides-"), "comp-overrides.yaml");
  writeFileSync(file, text);
  return file;
}

describe("lubu fix resolve --write-override", () => {
  it("fix resolve --write-override writes the entries and prints them", async () => {
    // Arrange
    const dir = await resolveHome();
    const file = overridesIn();

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--write-override",
      "--overrides",
      file,
    ]);

    // Assert
    expect(res.err).toBe("");
    expect(res.code).toBe(0);
    expect(res.out).toContain(`  overrides (${file}): 2 added, 0 already there`);
    expect(res.out).toContain("    + 1/a.cpp -> cf:1A");
    expect(res.out).toContain("    + 1/a2.cpp -> cf:1A");
    const written = parseOverrides(readFileSync(file, "utf8"));
    expect(written.map((o) => [o.path, o.problem])).toEqual([
      ["1/a.cpp", "cf:1A"],
      ["1/a2.cpp", "cf:1A"],
    ]);
    expect(written[0]?.reason).toContain("local:round-1-a");
    expect(readFileSync(file, "utf8")).toContain("# kept");
    expect((await resolveState(dir)).lookups).toEqual([]);
  });

  it("fix resolve --write-override --reason writes that reason", async () => {
    // Arrange
    const dir = await resolveHome();
    const file = overridesIn();

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--write-override",
      "--reason",
      "same statement as the contest",
      "--overrides",
      file,
    ]);

    // Assert
    expect(res.code).toBe(0);
    const reasons = parseOverrides(readFileSync(file, "utf8")).map((o) => o.reason);
    expect(reasons).toEqual(["same statement as the contest", "same statement as the contest"]);
  });

  it("fix resolve --write-override --dry-run shows the entries and writes nothing", async () => {
    // Arrange
    const dir = await resolveHome();
    const file = overridesIn();
    const before = await resolveState(dir);

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--write-override",
      "--dry-run",
      "--overrides",
      file,
    ]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain(`  overrides (${file}): would add 2, 0 already there`);
    expect(res.out).toContain("    + 1/a.cpp -> cf:1A");
    expect(res.out).toContain("dry run: nothing was written");
    expect(readFileSync(file, "utf8")).toBe(OVERRIDES_HEAD);
    expect(await resolveState(dir)).toEqual(before);
  });

  it("fix resolve --write-override --dry-run without --overrides reads the repository file and writes nothing", async () => {
    // Arrange: a dry run is the only way a test may touch the default file
    const dir = await resolveHome();
    const real = readFileSync(fileURLToPath(OVERRIDES_PATH), "utf8");
    const before = await resolveState(dir);

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--write-override",
      "--dry-run",
    ]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain(`overrides (${fileURLToPath(OVERRIDES_PATH)}): would add 2`);
    expect(readFileSync(fileURLToPath(OVERRIDES_PATH), "utf8")).toBe(real);
    expect(await resolveState(dir)).toEqual(before);
  });

  it("fix resolve --write-override with an entry already there lists it as present", async () => {
    // Arrange
    const dir = await resolveHome();
    const file = overridesIn(
      `${OVERRIDES_HEAD}  - path: 1/a.cpp\n    problem: cf:1A\n    reason: r\n`,
    );

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--write-override",
      "--overrides",
      file,
    ]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("1 added, 1 already there");
    expect(res.out).toContain("    = 1/a.cpp -> cf:1A");
    expect(parseOverrides(readFileSync(file, "utf8")).map((o) => o.path)).toEqual([
      "1/a.cpp",
      "1/a2.cpp",
    ]);
  });

  it("fix resolve --write-override with a conflicting entry fails and leaves database and file", async () => {
    // Arrange
    const dir = await resolveHome();
    const text = `${OVERRIDES_HEAD}  - path: 1/a.cpp\n    problem: cf:9Z\n    reason: r\n`;
    const file = overridesIn(text);
    const before = await resolveState(dir);

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--write-override",
      "--overrides",
      file,
    ]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("1/a.cpp");
    expect(res.err).toContain("cf:9Z");
    expect(readFileSync(file, "utf8")).toBe(text);
    expect(await resolveState(dir)).toEqual(before);
  });

  it("fix resolve --write-override with an unwritable folder fails and leaves the provisional problem", async () => {
    // Arrange
    const dir = await resolveHome();
    const file = overridesIn();
    const folder = dirname(file);
    chmodSync(folder, 0o555);
    const before = await resolveState(dir);

    try {
      // Act
      const res = await lubu(dir, [
        "fix",
        "resolve",
        "local:round-1-a",
        "cf:1A",
        "--write-override",
        "--overrides",
        file,
      ]);

      // Assert
      expect(res.code).not.toBe(0);
      expect(res.err).not.toBe("");
      expect(readFileSync(file, "utf8")).toBe(OVERRIDES_HEAD);
      expect(await resolveState(dir)).toEqual(before);
    } finally {
      chmodSync(folder, 0o755);
    }
  });

  it("fix resolve --write-override with no comp file fails", async () => {
    // Arrange
    const dir = await home([{ id: "local:round-1-a" }]);
    const db = openDatabase(join(dir, "lubu.db"));
    await seedProblem(db, "cf:1A");
    await db.destroy();
    const file = overridesIn();
    const before = await resolveState(dir);

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--write-override",
      "--overrides",
      file,
    ]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("no file of the comp");
    expect(readFileSync(file, "utf8")).toBe(OVERRIDES_HEAD);
    expect(await resolveState(dir)).toEqual(before);
  });

  it("fix resolve --overrides without --write-override fails", async () => {
    // Arrange
    const dir = await resolveHome();
    const before = await resolveState(dir);

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--overrides",
      overridesIn(),
    ]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("--write-override");
    expect(await resolveState(dir)).toEqual(before);
  });

  it("fix resolve --reason without --write-override fails", async () => {
    // Arrange
    const dir = await resolveHome();
    const before = await resolveState(dir);

    // Act
    const res = await lubu(dir, [
      "fix",
      "resolve",
      "local:round-1-a",
      "cf:1A",
      "--reason",
      "because",
    ]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("--write-override");
    expect(await resolveState(dir)).toEqual(before);
  });

  it("fix resolve without --write-override writes no overrides and prints no overrides line", async () => {
    // Arrange
    const dir = await resolveHome();

    // Act
    const res = await lubu(dir, ["fix", "resolve", "local:round-1-a", "cf:1A"]);

    // Assert
    expect(res.out).not.toContain("overrides");
  });
});

/** The labels of a problem as the database holds them, without ids. */
async function labelRows(dir: string, problem = "cf:2154B") {
  const db = openDatabase(join(dir, "lubu.db"));
  const rows = await db
    .selectFrom("problem_label")
    .select(["problem_id", "node_id", "role", "confidence", "source", "taxonomy_version"])
    .where("problem_id", "=", problem)
    .orderBy("source")
    .orderBy("node_id")
    .execute();
  await db.destroy();
  return rows;
}

/** A data folder with `cf:2154B`, an agent label and a judge tag on it. */
async function labelHome(options: { others?: boolean; alias?: boolean } = {}): Promise<string> {
  const dir = tempDir("lubu-fix-cli-");
  const db = openDatabase(join(dir, "lubu.db"));
  await migrateToLatest(db);
  await seedProblem(db, "cf:2154B");
  if (options.alias === true) {
    await db
      .insertInto("problem_alias")
      .values({
        alias: "local:old-2154-b",
        problem_id: "cf:2154B",
        source: "lubu-fix",
        created_at: SEED_STAMP,
      })
      .execute();
  }
  if (options.others !== false) {
    const run = await seedAgentRun(db);
    await db
      .insertInto("problem_label")
      .values([
        {
          problem_id: "cf:2154B",
          node_id: "greedy",
          role: "primary",
          confidence: 0.8,
          source: "agent",
          source_detail: null,
          agent_run_id: run,
          taxonomy_version: 1,
          created_at: SEED_STAMP,
        },
        {
          problem_id: "cf:2154B",
          node_id: "binary-search",
          role: "secondary",
          confidence: 0.5,
          source: "judge-tag",
          source_detail: "binary search",
          agent_run_id: null,
          taxonomy_version: 1,
          created_at: SEED_STAMP,
        },
      ])
      .execute();
  }
  await db.destroy();
  return dir;
}

describe("lubu fix label", () => {
  it("fix label writes the positional nodes as primary and --secondary as secondary", async () => {
    // Arrange
    const dir = await labelHome({ others: false });

    // Act
    const res = await lubu(dir, [
      "fix",
      "label",
      "cf:2154B",
      "dp-classic",
      "idea-parity",
      "--secondary",
      "greedy",
      "two-pointers",
    ]);

    // Assert
    expect(res.err).toBe("");
    expect(res.code).toBe(0);
    expect(await labelRows(dir)).toEqual(
      [
        ["dp-classic", "primary"],
        ["greedy", "secondary"],
        ["idea-parity", "primary"],
        ["two-pointers", "secondary"],
      ].map(([node, role]) => ({
        problem_id: "cf:2154B",
        node_id: node,
        role,
        confidence: 1,
        source: "manual",
        taxonomy_version: 1,
      })),
    );
  });

  it("fix label replaces the manual labels and prints before and after", async () => {
    // Arrange
    const dir = await labelHome({ others: false });
    await lubu(dir, ["fix", "label", "cf:2154B", "dp-classic", "--secondary", "greedy"]);

    // Act
    const res = await lubu(dir, ["fix", "label", "cf:2154B", "binary-search"]);

    // Assert
    expect(res.err).toBe("");
    expect(res.out).toBe(
      [
        "labels of cf:2154B",
        "manual before:",
        "  primary dp-classic 1",
        "  secondary greedy 1",
        "manual after:",
        "  primary binary-search 1",
        "1 added, 2 removed",
        "",
      ].join("\n"),
    );
    expect((await labelRows(dir)).map((r) => r.node_id)).toEqual(["binary-search"]);
  });

  it("fix label with only --secondary writes secondary labels", async () => {
    // Arrange
    const dir = await labelHome({ others: false });

    // Act
    const res = await lubu(dir, ["fix", "label", "cf:2154B", "--secondary", "greedy"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      [
        "labels of cf:2154B",
        "manual before:",
        "  (none)",
        "manual after:",
        "  secondary greedy 1",
        "1 added, 0 removed",
        "",
      ].join("\n"),
    );
  });

  it("fix label leaves the agent and judge-tag labels alone", async () => {
    // Arrange
    const dir = await labelHome();
    const before = (await labelRows(dir)).filter((r) => r.source !== "manual");

    // Act
    await lubu(dir, ["fix", "label", "cf:2154B", "dp-classic"]);
    await lubu(dir, ["fix", "label", "cf:2154B", "two-pointers", "--secondary", "greedy"]);

    // Assert
    const after = await labelRows(dir);
    expect(after.filter((r) => r.source !== "manual")).toEqual(before);
    expect(after.filter((r) => r.source === "manual").map((r) => r.node_id)).toEqual([
      "greedy",
      "two-pointers",
    ]);
  });

  it("fix label given an unknown node fails naming it and writes nothing", async () => {
    // Arrange
    const dir = await labelHome({ others: false });
    await lubu(dir, ["fix", "label", "cf:2154B", "dp-classic"]);

    // Act
    const res = await lubu(dir, ["fix", "label", "cf:2154B", "binary-search", "no-such-node"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.out).toBe("");
    expect(res.err).toContain("no-such-node");
    expect((await labelRows(dir)).map((r) => r.node_id)).toEqual(["dp-classic"]);
  });

  it("fix label given an ancestor and its descendant fails and keeps the earlier labels", async () => {
    // Arrange
    const dir = await labelHome({ others: false });
    await lubu(dir, ["fix", "label", "cf:2154B", "dp-classic"]);

    // Act
    const res = await lubu(dir, ["fix", "label", "cf:2154B", "sorting", "coordinate-compression"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("sorting");
    expect(res.err).toContain("coordinate-compression");
    expect((await labelRows(dir)).map((r) => r.node_id)).toEqual(["dp-classic"]);
  });

  it("fix label given a fourth primary of a dimension fails", async () => {
    // Arrange
    const dir = await labelHome({ others: false });

    // Act
    const res = await lubu(dir, [
      "fix",
      "label",
      "cf:2154B",
      "binary-search",
      "two-pointers",
      "prefix-sums",
      "greedy",
    ]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("4 primaries");
    expect(await labelRows(dir)).toEqual([]);
  });

  it("fix label --clear removes the manual labels and keeps the others", async () => {
    // Arrange
    const dir = await labelHome();
    await lubu(dir, ["fix", "label", "cf:2154B", "dp-classic", "--secondary", "two-pointers"]);

    // Act
    const res = await lubu(dir, ["fix", "label", "cf:2154B", "--clear"]);

    // Assert
    expect(res.err).toBe("");
    expect(res.out).toBe(
      [
        "labels of cf:2154B",
        "manual before:",
        "  primary dp-classic 1",
        "  secondary two-pointers 1",
        "manual after:",
        "  (none)",
        "0 added, 2 removed",
        "",
      ].join("\n"),
    );
    expect((await labelRows(dir)).map((r) => r.source)).toEqual(["agent", "judge-tag"]);
  });

  it("fix label without nodes prints the labels by source and writes nothing", async () => {
    // Arrange
    const dir = await labelHome();
    await lubu(dir, ["fix", "label", "cf:2154B", "dp-classic"]);
    const before = await labelRows(dir);

    // Act
    const res = await lubu(dir, ["fix", "label", "cf:2154B"]);

    // Assert
    expect(res.err).toBe("");
    expect(res.code).toBe(0);
    expect(res.out).toBe(
      [
        "labels of cf:2154B",
        "manual:",
        "  primary dp-classic 1",
        "agent:",
        "  primary greedy 0.8",
        "judge-tag:",
        "  secondary binary-search 0.5",
        "",
      ].join("\n"),
    );
    expect(await labelRows(dir)).toEqual(before);
  });

  it("fix label --clear with nodes fails and writes nothing", async () => {
    // Arrange
    const dir = await labelHome({ others: false });
    await lubu(dir, ["fix", "label", "cf:2154B", "dp-classic"]);

    // Act
    const res = await lubu(dir, ["fix", "label", "cf:2154B", "greedy", "--clear"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("--clear");
    expect((await labelRows(dir)).map((r) => r.node_id)).toEqual(["dp-classic"]);
  });

  it("fix label follows an alias to the real problem", async () => {
    // Arrange
    const dir = await labelHome({ others: false, alias: true });

    // Act
    const res = await lubu(dir, ["fix", "label", "local:old-2154-b", "dp-classic"]);

    // Assert
    expect(res.err).toBe("");
    expect(res.out).toContain("labels of cf:2154B\n");
    expect((await labelRows(dir)).map((r) => r.node_id)).toEqual(["dp-classic"]);
  });

  it("fix label given an unknown problem fails and writes nothing", async () => {
    // Arrange
    const dir = await labelHome({ others: false });

    // Act
    const res = await lubu(dir, ["fix", "label", "cf:999Z", "dp-classic"]);
    const show = await lubu(dir, ["fix", "label", "cf:999Z"]);

    // Assert
    for (const r of [res, show]) {
      expect(r.code).not.toBe(0);
      expect(r.out).toBe("");
      expect(r.err).toContain("cf:999Z");
    }
    expect(await labelRows(dir, "cf:999Z")).toEqual([]);
  });

  it("fix label given a data folder that is a file fails with the reason", async () => {
    // Arrange
    const dir = tempDir("lubu-fix-cli-");
    const file = join(dir, "not-a-folder");
    writeFileSync(file, "");

    // Act
    const res = await lubu(file, ["fix", "label", "cf:2154B", "dp-classic"]);

    // Assert
    expect(res.code).not.toBe(0);
    expect(res.err).toContain("not-a-folder");
  });
});
