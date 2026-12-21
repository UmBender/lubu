import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import { migrateToLatest, openDatabase, openDatabaseReadOnly } from "./db.ts";

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("database", () => {
  it("read only database given a write refuses it", async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), "lubu-db-"));
    dirs.push(dir);
    const file = join(dir, "lubu.db");
    const writable = openDatabase(file);
    await migrateToLatest(writable);
    await writable.destroy();

    // Act
    const db = openDatabaseReadOnly(file);
    const write = sql`create table t (x)`.execute(db);

    // Assert
    await expect(write).rejects.toThrow("readonly");
    await db.destroy();
  });

  it("read only database given a missing file fails and creates nothing", () => {
    const dir = mkdtempSync(join(tmpdir(), "lubu-db-"));
    dirs.push(dir);

    expect(() => openDatabaseReadOnly(join(dir, "lubu.db"))).toThrow();
    expect(existsSync(join(dir, "lubu.db"))).toBe(false);
  });

  it("database file opens in WAL mode with foreign keys on", async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), "lubu-db-"));
    dirs.push(dir);
    const db = openDatabase(join(dir, "lubu.db"));

    // Act
    const journal = await sql<{ journal_mode: string }>`pragma journal_mode`.execute(db);
    const fk = await sql<{ foreign_keys: number }>`pragma foreign_keys`.execute(db);
    await db.destroy();

    // Assert
    expect(journal.rows[0]?.journal_mode).toBe("wal");
    expect(fk.rows[0]?.foreign_keys).toBe(1);
  });

  it("migrate to latest returns applied names and nothing on a second run", async () => {
    // Arrange
    const db = openDatabase(":memory:");

    // Act
    const first = await migrateToLatest(db);
    const second = await migrateToLatest(db);
    await db.destroy();

    // Assert
    expect(first).toEqual([
      "0001-initial",
      "0002-problem-lookup",
      "0003-agent-run-item",
      "0004-catalog-problem",
      "0005-difficulty-estimate",
      "0006-capture",
      "0007-review",
      "0008-peer-benchmark",
    ]);
    expect(second).toEqual([]);
  });

  it("migrate to latest given a failing migration throws", async () => {
    // Arrange
    const db = openDatabase(":memory:");
    const broken = { "0001-broken": { up: () => Promise.reject(new Error("boom")) } };

    // Act
    const run = migrateToLatest(db, broken);

    // Assert
    await expect(run).rejects.toThrow("database migration failed");
    await db.destroy();
  });
});
