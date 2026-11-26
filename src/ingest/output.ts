// A source that never writes to the output cannot have been accepted
// (ADR-T02-3): bare templates and unfinished attempts.

const C_LIKE_OUTPUT =
  /\bcout\s*<<|\b(?:printf|puts|putchar|fputs|fwrite|print|println|write)\s*\(|\bfprintf\s*\(\s*stdout|System\.out/;
const PYTHON_OUTPUT = /\bprint\s*\(|\bstdout\.write\s*\(|\bos\.write\s*\(/;

/** True when the code (comments and string contents ignored) writes output. */
export function hasOutput(code: string, ext: string): boolean {
  return ext === "py"
    ? PYTHON_OUTPUT.test(stripPython(code))
    : C_LIKE_OUTPUT.test(stripCLike(code));
}

/** The index just after the closing `quote` of a literal opened before `from`. */
function skipString(code: string, from: number, quote: string): number {
  let i = from;
  while (i < code.length) {
    if (code[i] === "\\") i += 2;
    else if (code.startsWith(quote, i)) return i + quote.length;
    else if (quote.length === 1 && code[i] === "\n") return i;
    else i++;
  }
  return code.length;
}

/** Drops `//` and `/* *\/` comments and blanks the contents of literals. */
function stripCLike(code: string): string {
  let out = "";
  let i = 0;
  while (i < code.length) {
    const c = code[i] ?? "";
    if (code.startsWith("//", i)) {
      const end = code.indexOf("\n", i);
      i = end === -1 ? code.length : end;
    } else if (code.startsWith("/*", i)) {
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
      out += " ";
    } else if (c === '"' || (c === "'" && !/[0-9A-Za-z_]/.test(code[i - 1] ?? ""))) {
      // A quote after a digit is a C++14 digit separator (1'000'000).
      i = skipString(code, i + 1, c);
      out += `${c}${c}`;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Drops `#` comments and blanks the contents of literals (triple quotes too). */
function stripPython(code: string): string {
  let out = "";
  let i = 0;
  while (i < code.length) {
    const c = code[i] ?? "";
    if (c === "#") {
      const end = code.indexOf("\n", i);
      i = end === -1 ? code.length : end;
    } else if (c === '"' || c === "'") {
      const quote = code.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      i = skipString(code, i + quote.length, quote);
      out += `${c}${c}`;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}
