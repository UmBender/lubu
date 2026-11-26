import { describe, expect, it } from "vitest";
import { dataPaths, resolveDataDir } from "./data-dir.ts";

describe("data dir", () => {
  it("data dir given LUBU_HOME resolves it against the working folder", () => {
    // Arrange
    const env = { LUBU_HOME: ".lubu", XDG_DATA_HOME: "/xdg", HOME: "/home/u" };

    // Act
    const relative = resolveDataDir(env, "/repo");
    const absolute = resolveDataDir({ ...env, LUBU_HOME: "/data/lubu" }, "/repo");

    // Assert
    expect(relative).toBe("/repo/.lubu");
    expect(absolute).toBe("/data/lubu");
  });

  it("data dir without LUBU_HOME uses XDG_DATA_HOME", () => {
    // Act
    const dir = resolveDataDir({ LUBU_HOME: "", XDG_DATA_HOME: "/xdg", HOME: "/home/u" }, "/repo");

    // Assert
    expect(dir).toBe("/xdg/lubu");
  });

  it("data dir without LUBU_HOME nor XDG uses the home share folder", () => {
    // Act
    const dir = resolveDataDir({ HOME: "/home/u" }, "/repo");

    // Assert
    expect(dir).toBe("/home/u/.local/share/lubu");
  });

  it("data dir given a relative XDG_DATA_HOME ignores it", () => {
    // Act
    const dir = resolveDataDir({ XDG_DATA_HOME: "xdg", HOME: "/home/u" }, "/repo");

    // Assert
    expect(dir).toBe("/home/u/.local/share/lubu");
  });

  it("data dir without any variable throws", () => {
    // Act and Assert
    expect(() => resolveDataDir({}, "/repo")).toThrow(/LUBU_HOME/);
  });

  it("data paths name the database, the code store and the cache", () => {
    // Act
    const paths = dataPaths("/data/lubu");

    // Assert
    expect(paths).toEqual({
      root: "/data/lubu",
      db: "/data/lubu/lubu.db",
      code: "/data/lubu/code",
      cache: "/data/lubu/cache",
    });
  });
});
