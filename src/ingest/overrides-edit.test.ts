import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, tempDir } from "../../tests/fixtures/capture.ts";
import { OVERRIDES_PATH, parseOverrides, type Override } from "./config.ts";
import {
  appendOverrides,
  compPathsOf,
  OverrideConflictError,
  planOverrideEntries,
  writeOverridesFile,
} from "./overrides-edit.ts";

afterEach(cleanup);

const FILE = [
  "# Header comment, kept as is.",
  "version: 1",
  "",
  "overrides:",
  "  # why this one is out",
  "  - path: gempro/time_needed_to_buy_tickets",
  "    ignore: true",
  "    reason: LeetCode-style exercise",
  "  - path: contest/cf/57",
  "    contest: cf:57",
  "    reason: the whole folder",
  "",
].join("\n");

const entry = (path: string, problem = "cf:2171A", reason = "by hand") => ({
  path,
  problem,
  reason,
});

const existing = (fields: Partial<Override> & { path: string }): Override => ({
  ignore: false,
  problem: null,
  contest: null,
  name: null,
  url: null,
  reason: "r",
  ...fields,
});

describe("compPathsOf", () => {
  it("compPathsOf keeps relative source refs of comp, commit and submit attempts, sorted and distinct", () => {
    // Arrange
    const attempts = [
      { origin: "submit", source_ref: "contest/cf/57/b.cpp" },
      { origin: "comp", source_ref: "contest/cf/57/a.cpp" },
      { origin: "commit", source_ref: "contest/cf/57/a.cpp" },
      { origin: "comp", source_ref: "contest/cf/57/a.cpp" },
    ];

    // Act
    const paths = compPathsOf(attempts);

    // Assert
    expect(paths).toEqual(["contest/cf/57/a.cpp", "contest/cf/57/b.cpp"]);
  });

  it("compPathsOf ignores absolute source refs and other origins", () => {
    // Arrange
    const attempts = [
      { origin: "submit", source_ref: "/tmp/elsewhere/a.cpp" },
      { origin: "comp", source_ref: null },
      { origin: "cf-api", source_ref: "contest/cf/57/a.cpp" },
      { origin: "gempro", source_ref: "contest/cf/57/b.cpp" },
      { origin: "comp", source_ref: "contest/cf/57/c.cpp" },
    ];

    // Act
    const paths = compPathsOf(attempts);

    // Assert
    expect(paths).toEqual(["contest/cf/57/c.cpp"]);
  });
});

describe("planOverrideEntries", () => {
  it("planOverrideEntries skips an entry equal to an existing one", () => {
    // Arrange
    const old = [existing({ path: "a/b.cpp", problem: "cf:2171A" })];

    // Act
    const plan = planOverrideEntries(old, [entry("a/b.cpp"), entry("a/c.cpp")]);

    // Assert
    expect(plan.add).toEqual([entry("a/c.cpp")]);
    expect(plan.present).toEqual([entry("a/b.cpp")]);
  });

  it("planOverrideEntries given the same path with another problem throws", () => {
    // Arrange
    const old = [existing({ path: "a/b.cpp", problem: "cf:1A" })];

    // Act
    const act = () => planOverrideEntries(old, [entry("a/b.cpp")]);

    // Assert
    expect(act).toThrow(OverrideConflictError);
    expect(act).toThrow(/a\/b\.cpp/);
    expect(act).toThrow(/cf:1A/);
  });

  it("planOverrideEntries given the same path with ignore throws", () => {
    // Arrange
    const old = [existing({ path: "a/b.cpp", ignore: true })];

    // Act
    const act = () => planOverrideEntries(old, [entry("a/b.cpp")]);

    // Assert
    expect(act).toThrow(OverrideConflictError);
  });

  it("planOverrideEntries given the same path with a contest throws", () => {
    // Arrange
    const old = [existing({ path: "a/b.cpp", contest: "cf:57" })];

    // Act
    const act = () => planOverrideEntries(old, [entry("a/b.cpp")]);

    // Assert
    expect(act).toThrow(OverrideConflictError);
  });

  it("planOverrideEntries accepts a path covered by a folder override", () => {
    // Arrange
    const old = [existing({ path: "contest/cf/57", contest: "cf:57" })];

    // Act
    const plan = planOverrideEntries(old, [entry("contest/cf/57/a.cpp")]);

    // Assert
    expect(plan.add).toEqual([entry("contest/cf/57/a.cpp")]);
    expect(plan.present).toEqual([]);
  });
});

describe("appendOverrides", () => {
  it("appendOverrides keeps comments, order and existing entries and adds the new ones at the end", () => {
    // Arrange
    const added = [entry("contest/cf/57/a.cpp", "cf:57A", "tied by lubu fix resolve")];

    // Act
    const text = appendOverrides(FILE, added);

    // Assert
    for (const line of FILE.split("\n").filter((l) => l !== "")) expect(text).toContain(line);
    const at = (needle: string) => text.indexOf(needle);
    expect(at("# Header comment")).toBeLessThan(at("# why this one is out"));
    expect(at("gempro/time_needed_to_buy_tickets")).toBeLessThan(at("contest/cf/57\n"));
    expect(at("contest/cf/57\n")).toBeLessThan(at("contest/cf/57/a.cpp"));
    expect(parseOverrides(text).map((o) => o.path)).toEqual([
      "gempro/time_needed_to_buy_tickets",
      "contest/cf/57",
      "contest/cf/57/a.cpp",
    ]);
    expect(parseOverrides(text)[2]).toMatchObject({
      problem: "cf:57A",
      ignore: false,
      reason: "tied by lubu fix resolve",
    });
  });

  it("appendOverrides creates the list when overrides is empty or null", () => {
    // Arrange
    const heads = ["version: 1\noverrides:\n", "version: 1\noverrides: []\n", "version: 1\n"];

    for (const head of heads) {
      // Act
      const text = appendOverrides(head, [entry("a/b.cpp")]);

      // Assert
      expect(parseOverrides(text)).toEqual([
        {
          path: "a/b.cpp",
          ignore: false,
          problem: "cf:2171A",
          contest: null,
          name: null,
          url: null,
          reason: "by hand",
        },
      ]);
    }
  });

  it("appendOverrides given the overrides file of the repository keeps its text as the start", () => {
    // Arrange
    const real = readFileSync(OVERRIDES_PATH, "utf8");

    // Act
    const text = appendOverrides(real, [entry("contest/cf/1/a.cpp")]);

    // Assert
    expect(text.startsWith(real.trimEnd())).toBe(true);
    expect(parseOverrides(text)).toHaveLength(parseOverrides(real).length + 1);
  });

  it("appendOverrides given no entries returns the text unchanged", () => {
    // Act
    const text = appendOverrides(FILE, []);

    // Assert
    expect(text).toBe(FILE);
  });

  it("appendOverrides keeps a reason with a colon and a quote readable by parseOverrides", () => {
    // Arrange
    const reason = `tied: "by hand" # not a comment`;

    // Act
    const text = appendOverrides(FILE, [entry("a/b.cpp", "cf:1A", reason)]);

    // Assert
    expect(parseOverrides(text).at(-1)?.reason).toBe(reason);
  });

  it("appendOverrides given a document that parseOverrides refuses throws and returns nothing", () => {
    // Arrange
    const bad = [entry("a/b.cpp", "not an id")];

    // Act
    const act = () => appendOverrides(FILE, bad);

    // Assert
    expect(act).toThrow(/overrides/);
  });

  it("appendOverrides given a file that is not valid overrides throws", () => {
    // Act
    const act = () => appendOverrides("version: 2\n", [entry("a/b.cpp")]);

    // Assert
    expect(act).toThrow(/overrides/);
  });
});

describe("writeOverridesFile", () => {
  it("writeOverridesFile replaces the file and leaves no temporary file", () => {
    // Arrange
    const dir = tempDir("lubu-overrides-");
    const file = join(dir, "overrides.yaml");
    writeFileSync(file, "old");

    // Act
    writeOverridesFile(file, FILE);

    // Assert
    expect(readFileSync(file, "utf8")).toBe(FILE);
    expect(readdirSync(dir)).toEqual(["overrides.yaml"]);
  });

  it("writeOverridesFile given a folder that does not exist throws and leaves nothing", () => {
    // Arrange
    const dir = tempDir("lubu-overrides-");

    // Act
    const act = () => writeOverridesFile(join(dir, "missing", "overrides.yaml"), FILE);

    // Assert
    expect(act).toThrow();
    expect(existsSync(join(dir, "missing"))).toBe(false);
  });

  it("writeOverridesFile given a read-only folder throws and keeps the old file", () => {
    // Arrange
    const dir = tempDir("lubu-overrides-");
    const sub = join(dir, "ro");
    mkdirSync(sub);
    const file = join(sub, "overrides.yaml");
    writeFileSync(file, "old");
    chmodSync(sub, 0o555);

    try {
      // Act
      const act = () => writeOverridesFile(file, FILE);

      // Assert
      expect(act).toThrow();
      expect(readFileSync(file, "utf8")).toBe("old");
      expect(readdirSync(sub)).toEqual(["overrides.yaml"]);
    } finally {
      chmodSync(sub, 0o755);
    }
  });
});
