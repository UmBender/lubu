import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkHintAnswer, type HintLevel } from "./hint-schema.ts";

const level = fc.constantFrom<HintLevel>(1, 2, 3);
const prose = fc.string({ minLength: 1 }).filter((s) => !s.includes("```"));
const withFence = fc
  .tuple(fc.string(), fc.string())
  .map(([before, after]) => `${before}\`\`\`${after}`);

describe("hint answer properties", () => {
  it("hint answer check accepts exactly the answers without fenced code and with the right level", () => {
    fc.assert(
      fc.property(
        level,
        level,
        fc.oneof(prose, withFence),
        fc.oneof(prose, withFence),
        (asked, got, hint, question) => {
          // Act
          const result = checkHintAnswer(
            { level: got, hint, follow_up_question: question },
            asked,
          );

          // Assert
          const expected = asked === got && !hint.includes("```") && !question.includes("```");
          expect(result.ok).toBe(expected);
        },
      ),
    );
  });
});
