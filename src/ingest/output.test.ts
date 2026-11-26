import { describe, expect, it } from "vitest";
import { STUB } from "../../tests/fixtures/comp-repo.ts";
import { hasOutput } from "./output.ts";

describe("output detector", () => {
  it("output detector given a bare template finds no output", () => {
    // Arrange: the 2026 template, with only `main` and the I/O setup
    const bare = [
      "#include <bits/stdc++.h>",
      "using namespace std;",
      "int main() {",
      "    cin.tie(0)->sync_with_stdio(0);",
      "    return 0;",
      "}",
    ].join("\n");

    // Act and Assert
    expect(hasOutput(STUB, "cpp")).toBe(false);
    expect(hasOutput(bare, "cpp")).toBe(false);
  });

  it("output detector ignores commented output and stream ties", () => {
    // Arrange
    const code = [
      "void solution() {",
      "  int n; cin >> n;",
      "  // cout << n << endl;",
      '  /* printf("%d", n);',
      '     puts("x"); */',
      '  cerr << "debug" << n;',
      "}",
      "int32_t main() { cin.tie(0), cout.tie(0); solution(); }",
    ].join("\n");

    // Act and Assert
    expect(hasOutput(code, "cpp")).toBe(false);
  });

  it("output detector given a line comment before code still sees the output", () => {
    // Arrange: a comment regex that crosses lines would swallow the solution
    // (the T01 inventory bug, see its Log).
    const code = [
      "// clang-format off",
      "#include <bits/stdc++.h>",
      "// see /* the editorial",
      "int main() {",
      "  std::cout << 42 << '\\n';",
      "}",
      "// */",
    ].join("\n");
    const inString = 'int main() { printf("/* not a comment"); }';

    // Act and Assert
    expect(hasOutput(code, "cpp")).toBe(true);
    expect(hasOutput(inString, "cpp")).toBe(true);
    for (const call of [
      'printf("x")',
      "puts(s)",
      "putchar('a')",
      "fwrite(b, 1, n, stdout)",
      "cout<<x",
    ]) {
      expect(hasOutput(`int main() { ${call}; }`, "cpp")).toBe(true);
    }
  });

  it("output detector given python or kotlin print finds output", () => {
    // Act and Assert
    expect(hasOutput("n = int(input())\nprint(n * 2)\n", "py")).toBe(true);
    expect(hasOutput("import sys\nsys.stdout.write('x')\n", "py")).toBe(true);
    expect(hasOutput("n = int(input())\n# print(n)\ns = '# print(n)'\n", "py")).toBe(false);
    expect(hasOutput("fun main() {\n    println(readLine())\n}\n", "kt")).toBe(true);
    expect(hasOutput("fun main() {\n    // println(1)\n}\n", "kt")).toBe(false);
  });
});
