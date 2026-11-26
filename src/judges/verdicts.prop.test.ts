import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { VERDICTS } from "../store/schema.ts";
import { atcoderVerdict, cfVerdict, gemproVerdict } from "./verdicts.ts";

describe("judge verdict properties", () => {
  it("any verdict string maps to null or a database verdict", () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        for (const mapped of [
          cfVerdict(raw),
          atcoderVerdict(raw),
          gemproVerdict("finished", raw),
        ]) {
          if (mapped === null) continue;
          expect(VERDICTS).toContain(mapped.verdict);
          // An unknown verdict always keeps the original text.
          if (mapped.verdict === "UNKNOWN") expect(mapped.message).toBe(raw);
        }
      }),
    );
  });
});
