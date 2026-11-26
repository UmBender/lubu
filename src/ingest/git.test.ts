import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cpp, createRepo, hermeticGitEnv } from "../../tests/fixtures/comp-repo.ts";
import { GitError, readRepo } from "./git.ts";

let repo = "";
let hashes: string[] = [];

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "lubu-git-"));
  hashes = createRepo(repo, [
    {
      subject: "add: question x from cses",
      date: "2025-01-01T12:00:00-03:00",
      write: { "questions/x/main.cpp": cpp("x") },
    },
  ]);
});

afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("git reader", () => {
  it("read repo given a ref returns its head, history, tree and blobs", () => {
    // Act
    const snapshot = readRepo(repo, "main", hermeticGitEnv());
    const [entry] = snapshot.tree;

    // Assert
    expect(snapshot.head).toBe(hashes[0]);
    expect(snapshot.commits.map((c) => c.subject)).toEqual(["add: question x from cses"]);
    expect(entry?.path).toBe("questions/x/main.cpp");
    expect(
      snapshot
        .read([entry?.hash ?? ""])
        .get(entry?.hash ?? "")
        ?.toString(),
    ).toBe(cpp("x"));
    expect(snapshot.read([]).size).toBe(0);
  });

  it("read repo given an unknown ref throws a git error naming it", () => {
    // Act and Assert
    expect(() => readRepo(repo, "nope", hermeticGitEnv())).toThrow(GitError);
    expect(() => readRepo(repo, "nope", hermeticGitEnv())).toThrow(/nope/);
  });
});
