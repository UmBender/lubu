import { describe, expect, it } from "vitest";
import {
  originCommits,
  parseBlobBatch,
  parseLog,
  parseMessages,
  parseTree,
  type CommitRecord,
} from "./git-log.ts";

const H1 = "a".repeat(40);
const H2 = "b".repeat(40);
const H3 = "c".repeat(40);
const H4 = "d".repeat(40);

describe("git output parsers", () => {
  it("message parser given full messages returns each by its commit", () => {
    // Arrange: `git log -z --format=%H%x1f%B`
    const raw = `${H1}\x1ffeat: one\n\nLubu-Commit: 1\n\0${H2}\x1ffeat: two\n\0`;

    // Act and Assert
    expect(parseMessages(raw)).toEqual(
      new Map([
        [H1, "feat: one\n\nLubu-Commit: 1\n"],
        [H2, "feat: two\n"],
      ]),
    );
    expect(parseMessages("")).toEqual(new Map());
    expect(() => parseMessages("not a record\0")).toThrow("git log");
  });

  it("log parser given renames, empty commits and odd paths returns every change", () => {
    // Arrange: `git log --reverse -z --name-status -M --format=%x1e%H%x1f%aI%x1f%s`
    const raw =
      `\x1e${H1}\x1f2024-01-07T10:00:00-03:00\x1ffeat: first\0` +
      `\nA\0a/x.cpp\0A\0a/y z.cpp\0A\0algols/Knuth–Morris–Pratt/main.cpp\0` +
      `\x1e${H2}\x1f2026-11-26T03:26:19-03:00\x1fadd: second\0` +
      `\nR100\0a/x.cpp\0a/w.cpp\0M\0a/y z.cpp\0D\0algols/Knuth–Morris–Pratt/main.cpp\0` +
      `\x1e${H3}\x1f2026-11-26T03:26:19-03:00\x1fempty\0`;

    // Act
    const commits = parseLog(raw);

    // Assert
    expect(commits).toEqual([
      {
        hash: H1,
        authorDate: "2024-01-07T10:00:00-03:00",
        subject: "feat: first",
        changes: [
          { status: "A", path: "a/x.cpp" },
          { status: "A", path: "a/y z.cpp" },
          { status: "A", path: "algols/Knuth–Morris–Pratt/main.cpp" },
        ],
      },
      {
        hash: H2,
        authorDate: "2026-11-26T03:26:19-03:00",
        subject: "add: second",
        changes: [
          { status: "R", from: "a/x.cpp", path: "a/w.cpp" },
          { status: "M", path: "a/y z.cpp" },
          { status: "D", path: "algols/Knuth–Morris–Pratt/main.cpp" },
        ],
      },
      { hash: H3, authorDate: "2026-11-26T03:26:19-03:00", subject: "empty", changes: [] },
    ]);
    expect(parseLog("")).toEqual([]);
    expect(() => parseLog(`\x1e${H1}\x1fbad\0`)).toThrow(/git log/);
    expect(() => parseLog(`\x1e${H1}\x1fd\x1fs\0\nX\0p\0`)).toThrow(/status/);
  });

  it("tree parser keeps blobs and skips links and submodules", () => {
    // Arrange: `git ls-tree -r -z <ref>`
    const raw =
      `100644 blob ${H1}\tcontest/1/a.cpp\0` +
      `120000 blob ${H2}\tlink.cpp\0` +
      `160000 commit ${H3}\tvendor/lib\0` +
      `100755 blob ${H4}\tquestions/a b/build.sh\0`;

    // Act
    const entries = parseTree(raw);

    // Assert
    expect(entries).toEqual([
      { hash: H1, path: "contest/1/a.cpp" },
      { hash: H4, path: "questions/a b/build.sh" },
    ]);
    expect(() => parseTree("garbage\0")).toThrow(/ls-tree/);
  });

  it("blob batch parser splits contents by size", () => {
    // Arrange: `git cat-file --batch` answers
    const raw = Buffer.concat([
      Buffer.from(`${H1} blob 6\nhi\nyo\n\n`),
      Buffer.from(`${H2} blob 0\n\n`),
      Buffer.from(`${H3} blob 3\n`),
      Buffer.from([0, 255, 10]),
      Buffer.from("\n"),
    ]);

    // Act
    const blobs = parseBlobBatch(raw);

    // Assert
    expect([...blobs.keys()]).toEqual([H1, H2, H3]);
    expect(blobs.get(H1)?.toString()).toBe("hi\nyo\n");
    expect(blobs.get(H2)?.length).toBe(0);
    expect(blobs.get(H3)).toEqual(Buffer.from([0, 255, 10]));
    expect(() => parseBlobBatch(Buffer.from(`${H4} missing\n`))).toThrow(/missing/);
  });

  it("origin map gives each path the commit that first added it", () => {
    // Arrange
    const commit = (hash: string, changes: CommitRecord["changes"]): CommitRecord => ({
      hash,
      authorDate: "2024-01-01T00:00:00Z",
      subject: hash,
      changes,
    });
    const commits = [
      commit(H1, [
        { status: "A", path: "x" },
        { status: "A", path: "y" },
      ]),
      commit(H2, [
        { status: "R", from: "x", path: "w" },
        { status: "A", path: "z" },
        { status: "C", from: "z", path: "z2" },
      ]),
      commit(H3, [
        { status: "D", path: "y" },
        { status: "M", path: "w" },
        { status: "M", path: "untracked-before" },
      ]),
      commit(H4, [{ status: "A", path: "y" }]),
    ];

    // Act
    const origin = originCommits(commits);

    // Assert
    expect(Object.fromEntries([...origin].map(([path, c]) => [path, c.hash]))).toEqual({
      w: H1,
      z: H2,
      z2: H2,
      "untracked-before": H3,
      y: H4,
    });
  });
});
