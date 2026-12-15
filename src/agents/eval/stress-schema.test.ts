import { describe, expect, it } from "vitest";
import { quotesStatement, StressProposalSchema } from "./stress-schema.ts";

const PROGRAMS = {
  unique_output: true,
  proposal: { generator_cpp: "int main(){}", brute_cpp: "int main(){}", max_tests: 200 },
};
const DIRECT = { unique_output: false, proposal: { input: "1\n", expected_output: "2\n" } };

describe("stress proposal schema", () => {
  it("stress proposal accepts programs or a direct counterexample and rejects anything else", () => {
    // Arrange
    const bad: unknown[] = [
      {},
      { proposal: PROGRAMS.proposal },
      { unique_output: true },
      { unique_output: true, proposal: {} },
      { unique_output: true, proposal: { generator_cpp: "int main(){}", max_tests: 10 } },
      { unique_output: true, proposal: { ...PROGRAMS.proposal, generator_cpp: "" } },
      { unique_output: true, proposal: { ...PROGRAMS.proposal, max_tests: 0 } },
      { unique_output: true, proposal: { ...PROGRAMS.proposal, max_tests: 1.5 } },
      { unique_output: true, proposal: { input: "1\n" } },
      { unique_output: true, proposal: { ...PROGRAMS.proposal, ...DIRECT.proposal } },
      { ...DIRECT, statement: "text" },
    ];

    // Act and assert
    expect(StressProposalSchema.parse(PROGRAMS)).toEqual(PROGRAMS);
    expect(StressProposalSchema.parse(DIRECT)).toEqual(DIRECT);
    for (const value of bad) {
      expect(StressProposalSchema.safeParse(value).success, JSON.stringify(value)).toBe(false);
    }
  });
});

describe("statement check", () => {
  it("statement check finds a long quote whatever its spacing and ignores short ones", () => {
    // Arrange
    const statement =
      "A baker has n trays and wants to stack them so that no tray is above a smaller one. Print the number of stacks.";
    const long = statement.slice(10, 90);

    // Act and assert
    expect(quotesStatement(`// ${long}\nint main(){}`, statement)).toBe(true);
    expect(quotesStatement(long.replaceAll(" ", "\n  "), statement)).toBe(true);
    expect(quotesStatement("// n trays, no tray is above a smaller one", statement)).toBe(false);
    expect(quotesStatement("int main(){}", statement)).toBe(false);
    expect(quotesStatement("anything", "short")).toBe(false);
  });
});
