import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  parseBlobBatch,
  parseLog,
  parseMessages,
  type CommitRecord,
  type FileChange,
} from "./git-log.ts";

// Builds what git prints for these records, as the example test shows it
// (`git log --reverse -z --name-status -M --format=%x1e%H%x1f%aI%x1f%s`).
function formatLog(commits: CommitRecord[]): string {
  return commits
    .map((c) => {
      const header = `\x1e${c.hash}\x1f${c.authorDate}\x1f${c.subject}\0`;
      if (c.changes.length === 0) return header;
      const body = c.changes
        .map((ch) =>
          ch.from === undefined
            ? `${ch.status}\0${ch.path}\0`
            : `${ch.status}100\0${ch.from}\0${ch.path}\0`,
        )
        .join("");
      return `${header}\n${body}`;
    })
    .join("");
}

const hash = fc.stringMatching(/^[0-9a-f]{40}$/);
const path = fc.string({ minLength: 1, maxLength: 30 }).filter((p) => !p.includes("\0"));
const change: fc.Arbitrary<FileChange> = fc.oneof(
  fc.record({
    status: fc.constantFrom("A" as const, "M" as const, "D" as const, "T" as const),
    path,
  }),
  fc.record({ status: fc.constantFrom("R" as const, "C" as const), from: path, path }),
);
const commit: fc.Arbitrary<CommitRecord> = fc.record({
  hash,
  authorDate: fc.constantFrom("2024-01-07T10:00:00-03:00", "2026-11-26T03:26:19+00:00"),
  subject: fc
    .string({ maxLength: 40 })
    .filter((s) => !["\0", "\x1e", "\x1f", "\n"].some((c) => s.includes(c))),
  changes: fc.array(change, { maxLength: 5 }),
});

describe("git output parser properties", () => {
  it("message parser reads back any messages", () => {
    const message = fc.string({ maxLength: 60 }).filter((m) => !m.includes("\0"));
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(hash, message), { selector: (t) => t[0], maxLength: 6 }),
        (messages) => {
          const raw = messages.map(([h, m]) => `${h}\x1f${m}\0`).join("");

          expect([...parseMessages(raw)]).toEqual(messages);
        },
      ),
    );
  });

  it("log parser reads back any formatted history", () => {
    fc.assert(
      fc.property(fc.array(commit, { maxLength: 6 }), (commits) => {
        // Act and Assert
        expect(parseLog(formatLog(commits))).toEqual(commits);
      }),
    );
  });

  it("blob batch parser reads back any batch", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(hash, fc.uint8Array({ maxLength: 64 })), { selector: (t) => t[0] }),
        (blobs) => {
          // Arrange
          const raw = Buffer.concat(
            blobs.flatMap(([h, bytes]) => [
              Buffer.from(`${h} blob ${bytes.length}\n`),
              Buffer.from(bytes),
              Buffer.from("\n"),
            ]),
          );

          // Act
          const parsed = parseBlobBatch(raw);

          // Assert
          expect([...parsed.keys()]).toEqual(blobs.map(([h]) => h));
          for (const [h, bytes] of blobs) expect(parsed.get(h)).toEqual(Buffer.from(bytes));
        },
      ),
    );
  });
});
