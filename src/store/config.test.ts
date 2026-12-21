import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configPath, loadUserConfig, notesDir, recordCaptureSince } from "./config.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function dataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-config-"));
  dirs.push(dir);
  return dir;
}

const SINCE = "2026-12-03T12:00:00.000Z";

describe("capture date", () => {
  it.each(["", "\n", "# only a comment\n", "# no newline at the end"])(
    "capture date given a config %o is written",
    (content) => {
      const dir = dataDir();
      writeFileSync(configPath(dir), content);

      recordCaptureSince(dir, SINCE);

      expect(loadUserConfig(dir)).toEqual({ handles: {}, capture_since: SINCE });
    },
  );

  it("capture date given no data folder creates it with the date", () => {
    const dir = join(dataDir(), "new");

    recordCaptureSince(dir, SINCE);

    expect(loadUserConfig(dir).capture_since).toBe(SINCE);
  });

  it("capture date keeps the rest of the file and its comments", () => {
    const dir = dataDir();
    writeFileSync(configPath(dir), "# mine\nhandles: {codeforces: owner-cf}\n");

    recordCaptureSince(dir, SINCE);

    expect(readFileSync(configPath(dir), "utf8")).toContain("# mine");
    expect(loadUserConfig(dir)).toEqual({
      handles: { codeforces: "owner-cf" },
      capture_since: SINCE,
    });
  });

  it("capture date already set is never moved", () => {
    const dir = dataDir();
    writeFileSync(configPath(dir), "capture_since: 2026-01-01\n");

    recordCaptureSince(dir, SINCE);

    expect(loadUserConfig(dir).capture_since).toBe("2026-01-01");
  });

  it("capture date that is not a date is refused", () => {
    const dir = dataDir();
    writeFileSync(configPath(dir), "capture_since: soon\n");

    expect(() => loadUserConfig(dir)).toThrow("capture_since");
  });
});

describe("user config", () => {
  it("user config given no file is empty", () => {
    // Act and Assert
    expect(loadUserConfig(dataDir())).toEqual({ handles: {} });
  });

  it("user config reads the handles", () => {
    // Arrange
    const dir = dataDir();
    writeFileSync(configPath(dir), "handles:\n  codeforces: owner-cf\n  atcoder: owner-ac\n");

    // Act
    const config = loadUserConfig(dir);

    // Assert
    expect(configPath(dir)).toBe(join(dir, "config.yaml"));
    expect(config).toEqual({ handles: { codeforces: "owner-cf", atcoder: "owner-ac" } });
  });

  it("user config given an empty file is empty", () => {
    // Arrange
    const dir = dataDir();
    writeFileSync(configPath(dir), "");

    // Act and Assert
    expect(loadUserConfig(dir)).toEqual({ handles: {} });
  });

  it("user config given an invalid file throws with its path", () => {
    // Arrange
    const bad = dataDir();
    writeFileSync(configPath(bad), "handles:\n  codeforces: [not, a, handle]\n");
    const broken = dataDir();
    writeFileSync(configPath(broken), "handles: {\n");

    // Act and Assert
    expect(() => loadUserConfig(bad)).toThrow(configPath(bad));
    expect(() => loadUserConfig(broken)).toThrow(configPath(broken));
  });

  it("user config reads the classify models", () => {
    // Arrange
    const dir = dataDir();
    writeFileSync(
      configPath(dir),
      "agents:\n  classify:\n    simple: model-a\n    strong: model-b\n",
    );

    // Act and Assert
    expect(loadUserConfig(dir)).toEqual({
      handles: {},
      agents: { classify: { simple: "model-a", strong: "model-b" } },
    });
  });

  it("user config reads plan size mix and contestOffset", () => {
    // Arrange
    const dir = dataDir();
    writeFileSync(
      configPath(dir),
      "plan:\n  size: 8\n  contestOffset: 150\n  mix:\n    upsolve: 3\n    weak-topic: 2\n    review: 2\n    new-problem: 1\n",
    );

    // Act and Assert
    expect(loadUserConfig(dir)).toEqual({
      handles: {},
      plan: {
        size: 8,
        contestOffset: 150,
        mix: { upsolve: 3, "weak-topic": 2, review: 2, "new-problem": 1 },
      },
    });
  });

  it("user config rejects negative plan size or mix", () => {
    // Arrange
    const badSize = dataDir();
    writeFileSync(configPath(badSize), "plan:\n  size: -1\n");
    const badMix = dataDir();
    writeFileSync(configPath(badMix), "plan:\n  mix:\n    upsolve: -2\n");

    // Act and Assert
    expect(() => loadUserConfig(badSize)).toThrow(configPath(badSize));
    expect(() => loadUserConfig(badMix)).toThrow(configPath(badMix));
  });

  it("user config reads the estimate model as object or string", () => {
    // Arrange
    const objDir = dataDir();
    writeFileSync(configPath(objDir), "agents:\n  estimate:\n    model: model-est\n");
    const strDir = dataDir();
    writeFileSync(configPath(strDir), "agents:\n  estimate: model-est-str\n");

    // Act and Assert
    expect(loadUserConfig(objDir)).toEqual({
      handles: {},
      agents: { estimate: { model: "model-est" } },
    });
    expect(loadUserConfig(strDir)).toEqual({
      handles: {},
      agents: { estimate: "model-est-str" },
    });
  });

  it("user config parses agents.eval with agent, model and effort", () => {
    // Arrange
    const dir = dataDir();
    writeFileSync(
      configPath(dir),
      "agents:\n  eval:\n    agent: claude\n    model: opus\n    effort: high\n",
    );

    // Act and Assert
    expect(loadUserConfig(dir)).toEqual({
      handles: {},
      agents: { eval: { agent: "claude", model: "opus", effort: "high" } },
    });
  });

  it("user config reads benchmarks settings and rejects invalid values", () => {
    // Arrange
    const dir = dataDir();
    writeFileSync(
      configPath(dir),
      "benchmarks:\n  peerHalfWidth: 120\n  higherLowOffset: 250\n  higherHighOffset: 450\n  minSampleSize: 10\n",
    );
    const badSample = dataDir();
    writeFileSync(configPath(badSample), "benchmarks:\n  minSampleSize: 0\n");

    // Act and Assert
    expect(loadUserConfig(dir)).toEqual({
      handles: {},
      benchmarks: {
        peerHalfWidth: 120,
        higherLowOffset: 250,
        higherHighOffset: 450,
        minSampleSize: 10,
      },
    });
    expect(() => loadUserConfig(badSample)).toThrow(configPath(badSample));
  });
});

describe("notes folder", () => {
  it("config given notes accepts the folder", () => {
    // Arrange
    const dir = dataDir();
    writeFileSync(configPath(dir), "notes: ~/infos/vault\n");

    // Act
    const config = loadUserConfig(dir);

    // Assert
    expect(config).toEqual({ handles: {}, notes: "~/infos/vault" });
  });

  it("config given an empty notes key is invalid", () => {
    // Arrange
    const dir = dataDir();
    writeFileSync(configPath(dir), 'notes: ""\n');

    // Act & Assert
    expect(() => loadUserConfig(dir)).toThrow(/notes/);
  });

  it("notes dir given no notes key returns null", () => {
    // Act & Assert
    expect(notesDir({ handles: {} }, { HOME: "/home/me" }, "/data")).toBeNull();
  });

  it("notes dir given a tilde path expands it with HOME", () => {
    // Act
    const nested = notesDir({ handles: {}, notes: "~/infos/vault" }, { HOME: "/home/me" }, "/d");
    const bare = notesDir({ handles: {}, notes: "~" }, { HOME: "/home/me" }, "/d");

    // Assert
    expect(nested).toBe("/home/me/infos/vault");
    expect(bare).toBe("/home/me");
  });

  it("notes dir given a relative path resolves it against the data folder", () => {
    // Act & Assert
    expect(notesDir({ handles: {}, notes: "vault" }, {}, "/data/lubu")).toBe("/data/lubu/vault");
  });

  it("notes dir given an absolute path keeps it", () => {
    // Act & Assert
    expect(notesDir({ handles: {}, notes: "/srv/vault/" }, {}, "/data")).toBe("/srv/vault");
  });

  it("notes dir given a tilde and no HOME throws", () => {
    // Act & Assert
    expect(() => notesDir({ handles: {}, notes: "~/vault" }, {}, "/data")).toThrow(
      "cannot expand ~ in notes: HOME is not set",
    );
  });
});
