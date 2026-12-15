import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fixedClock } from "../../core/clock.ts";
import { programBench } from "./programs.ts";
import { CXX_FLAGS } from "./verify.ts";

// A stand-in for bwrap: the "compiler" copies the source, and the "program"
// prints its source, its arguments and its input.
const FAKE_BWRAP = `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const work = args[args.indexOf("--bind") + 1];
const command = args.slice(args.findIndex((a) => a.startsWith("hard_rss_limit_mb")) + 1);
appendFileSync(join(import.meta.dirname, "log"), JSON.stringify({ work, command, first: args[0] }) + "\\n");
if (command[1] === "--version") {
  process.stdout.write("g++ (FAKE) 1.2.3\\n");
} else if (command[0] === "fake-g++") {
  const source = readFileSync(join(work, "main.cpp"), "utf8");
  if (source.includes("broken")) {
    process.stderr.write("main.cpp:1:1: error: expected unqualified-id\\n");
    process.exitCode = 1;
  } else writeFileSync(join(work, "main"), source);
} else {
  const source = readFileSync(join(work, "main"), "utf8");
  process.stdout.write([source, command.slice(1).join(","), readFileSync(0, "utf8")].join("|"));
}
`;

interface Call {
  work: string;
  command: string[];
  first: string;
}

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "lubu-fake-bench-"));
  dirs.push(dir);
  const script = join(dir, "bwrap.mjs");
  writeFileSync(script, FAKE_BWRAP);
  const bench = programBench({
    cxx: "fake-g++",
    bwrap: process.execPath,
    prefixArgs: [script],
    clock: fixedClock(0),
  });
  const calls = () =>
    readFileSync(join(dir, "log"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Call);
  return { bench, calls };
}

describe("program bench", () => {
  it("program bench compiles each source in its own folder through the sandbox", async () => {
    // Arrange
    const { bench, calls } = setup();

    // Act
    const probe = await bench.probe();
    const built = await bench.session(async (compile) => [await compile("a"), await compile("b")]);

    // Assert
    expect(probe).toEqual({ ok: true, compiler: "g++ (FAKE) 1.2.3" });
    expect(built.map((b) => b.ok)).toEqual([true, true]);
    const seen = calls().slice(1);
    expect(seen.map((c) => c.command)).toEqual(
      [0, 1].map(() => ["fake-g++", ...CXX_FLAGS, "-o", "main", "main.cpp"]),
    );
    expect(new Set(seen.map((c) => c.work)).size).toBe(2);
    expect(seen.every((c) => c.first === "--unshare-all")).toBe(true);
  });

  it("program bench passes arguments and input to the program", async () => {
    // Arrange
    const { bench, calls } = setup();

    // Act: the first program still runs after the second one is compiled.
    const exits = await bench.session(async (compile) => {
      const a = await compile("a");
      const b = await compile("b");
      if (!a.ok || !b.ok) throw new Error("must compile");
      return [await a.program.run(["7", "3"], ""), await b.program.run([], "5\n")];
    });

    // Assert
    expect(exits.map((e) => e.stdout)).toEqual(["a|7,3|", "b||5\n"]);
    expect(calls().at(-2)?.command).toEqual(["./main", "7", "3"]);
  });

  it("program bench given a source that does not compile says why", async () => {
    // Act
    const built = await setup().bench.session((compile) => compile("broken"));

    // Assert
    expect(built).toEqual({
      ok: false,
      detail: "main.cpp:1:1: error: expected unqualified-id",
    });
  });

  it("program bench removes its folders even when the work fails", async () => {
    // Arrange
    const { bench, calls } = setup();

    // Act
    const failing = bench.session(async (compile) => {
      await compile("a");
      throw new Error("the work failed");
    });

    // Assert
    await expect(failing).rejects.toThrow("the work failed");
    const folders = calls().map((c) => c.work);
    expect(folders).toHaveLength(1);
    expect(folders.filter((f) => existsSync(f))).toEqual([]);
  });
});
