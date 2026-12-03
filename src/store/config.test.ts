import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configPath, loadUserConfig } from "./config.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function dataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lubu-config-"));
  dirs.push(dir);
  return dir;
}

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
});
