import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Clock } from "../../core/clock.ts";
import type { Sample } from "./samples.ts";
import { localVerifier, type VerifierLimits } from "./verify.ts";

// A stand-in for bwrap: it runs no compiler and no program, it plays the one
// named by the `// cc:` and `// run:` lines of the source it is given.
const FAKE_BWRAP = `
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
appendFileSync(join(import.meta.dirname, "log"), JSON.stringify(args) + "\\n");
const work = args[args.indexOf("--bind") + 1];
const command = args.slice(args.findIndex((a) => a.startsWith("hard_rss_limit_mb")) + 1);
const hang = () => {
  // A child that keeps the pipes open: only killing the whole group ends it.
  spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit" });
  setInterval(() => {}, 1000);
};
const mode = (text, key) => new RegExp("// " + key + ": (\\\\S+)").exec(text)?.[1];
if (command[0] === "missing-g++") {
  process.stderr.write("bwrap: execvp missing-g++: No such file or directory\\n");
  process.exitCode = 1;
} else if (command[0] === "blocked-g++") {
  process.stderr.write("bwrap: No permissions to create new namespace\\n");
  process.exitCode = 1;
} else if (command[1] === "--version") {
  process.stdout.write("g++ (FAKE) 1.2.3\\nCopyright\\n");
} else if (command[0] === "fake-g++") {
  const source = readFileSync(join(work, "main.cpp"), "utf8");
  const cc = mode(source, "cc");
  if (cc === "hang") hang();
  else if (cc === "error") {
    process.stderr.write("main.cpp:1:1: error: expected unqualified-id\\n");
    process.exitCode = 1;
  } else {
    if (cc === "warn") process.stderr.write("main.cpp:2:7: warning: unused variable 'x'\\n");
    writeFileSync(join(work, "main"), source);
  }
} else {
  const run = mode(readFileSync(join(work, "main"), "utf8"), "run");
  if (run === "hang") hang();
  else if (run === "asan") {
    process.stderr.write("noise\\n==2==ERROR: AddressSanitizer: heap-buffer-overflow on 0x50\\n");
    process.exitCode = 1;
  } else if (run === "exit") {
    process.exitCode = 3;
  } else if (run === "flood") {
    process.stdout.write("7\\n" + " ".repeat(5000));
  } else {
    process.stdout.write(readFileSync(0, "utf8").trim() + "  \\n\\n");
  }
}
`;

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Each reading is 7 ms after the one before. */
function tickingClock(): Clock {
  let now = 0;
  return { now: () => (now += 7) };
}

function setup(options: { cxx?: string; bwrap?: string; limits?: Partial<VerifierLimits> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "lubu-fake-bwrap-"));
  dirs.push(dir);
  const script = join(dir, "bwrap.mjs");
  writeFileSync(script, FAKE_BWRAP);
  const verifier = localVerifier({
    cxx: options.cxx ?? "fake-g++",
    bwrap: options.bwrap ?? process.execPath,
    prefixArgs: [script],
    clock: tickingClock(),
    ...(options.limits === undefined ? {} : { limits: options.limits }),
  });
  const calls = () =>
    readFileSync(join(dir, "log"), "utf8")
      .trim()
      .split("\n")
      .map((line) => {
        const args = JSON.parse(line) as string[];
        const start = args.findIndex((a) => a.startsWith("hard_rss_limit_mb")) + 1;
        return { args, command: args.slice(start), work: args[args.indexOf("--bind") + 1] ?? "" };
      });
  return { verifier, calls };
}

const COMPILER = "g++ (FAKE) 1.2.3";
const SEVEN: Sample = { name: "1", input: "7\n", expected: "7\n" };

describe("local verifier", () => {
  it("verifier runs the version check, the compiler and the program only through the sandbox", async () => {
    // Arrange
    const { verifier, calls } = setup();

    // Act
    const probe = await verifier.probe();
    await verifier.verify({ code: "// run: echo\n", samples: [SEVEN], compiler: COMPILER });

    // Assert
    expect(probe).toEqual({ ok: true, compiler: COMPILER });
    const seen = calls();
    expect(seen.map((c) => c.command[0])).toEqual(["fake-g++", "fake-g++", "./main"]);
    for (const { args } of seen) {
      expect(args[0]).toBe("--unshare-all");
      expect(args).toContain("--clearenv");
      expect(args.filter((a) => a.startsWith("/home") || a.startsWith("/root"))).toEqual([]);
    }
  });

  it("verifier compiles the code with the warning and sanitizer flags", async () => {
    // Arrange
    const { verifier, calls } = setup();

    // Act
    await verifier.verify({ code: "// run: echo\n", samples: [], compiler: COMPILER });

    // Assert
    expect(calls().map((c) => c.command)).toEqual([
      [
        "fake-g++",
        "-std=gnu++20",
        "-O1",
        "-g",
        "-Wall",
        "-Wextra",
        "-fsanitize=address,undefined",
        "-fno-sanitize-recover=undefined",
        "-o",
        "main",
        "main.cpp",
      ],
    ]);
  });

  it("verifier given compiler warnings keeps them and still runs", async () => {
    // Act
    const report = await setup().verifier.verify({
      code: "// cc: warn\n// run: echo\n",
      samples: [SEVEN],
      compiler: COMPILER,
    });

    // Assert
    expect(report).toMatchObject({
      status: "ran",
      compiler: COMPILER,
      warnings: "main.cpp:2:7: warning: unused variable 'x'",
      samples: [{ name: "1", status: "PASS" }],
    });
  });

  it("verifier given a compile error reports it and runs nothing", async () => {
    // Arrange
    const { verifier, calls } = setup();

    // Act
    const report = await verifier.verify({
      code: "// cc: error\n",
      samples: [SEVEN],
      compiler: COMPILER,
    });

    // Assert
    expect(report).toEqual({
      status: "compile-error",
      compiler: COMPILER,
      detail: "main.cpp:1:1: error: expected unqualified-id",
    });
    expect(calls()).toHaveLength(1);
  });

  it("verifier given a compiler over the time limit reports a compile error", async () => {
    // Act
    const report = await setup({ limits: { compileMs: 300 } }).verifier.verify({
      code: "// cc: hang\n",
      samples: [SEVEN],
      compiler: COMPILER,
    });

    // Assert
    expect(report).toMatchObject({
      status: "compile-error",
      detail: "the compiler reached the time limit of 300 ms",
    });
  });

  it("verifier given a sanitizer report marks the sample RE with the diagnostic", async () => {
    // Arrange
    const { verifier } = setup();

    // Act
    const asan = await verifier.verify({
      code: "// run: asan\n",
      samples: [SEVEN],
      compiler: COMPILER,
    });
    const plain = await verifier.verify({
      code: "// run: exit\n",
      samples: [SEVEN],
      compiler: COMPILER,
    });

    // Assert
    expect(asan).toMatchObject({
      samples: [
        {
          status: "RE",
          detail: "==2==ERROR: AddressSanitizer: heap-buffer-overflow on 0x50",
        },
      ],
    });
    expect(plain).toMatchObject({ samples: [{ status: "RE", detail: "exit code 3" }] });
  });

  it("verifier runs each sample and reports PASS, WA with a short diff and the time", async () => {
    // Act
    const report = await setup().verifier.verify({
      code: "// run: echo\n",
      samples: [SEVEN, { name: "2", input: "8\n", expected: "9\n" }],
      compiler: COMPILER,
    });

    // Assert
    expect(report).toEqual({
      status: "ran",
      compiler: COMPILER,
      warnings: null,
      samples: [
        { name: "1", status: "PASS", timeMs: 7, input: "7\n", detail: null },
        {
          name: "2",
          status: "WA",
          timeMs: 7,
          input: "8\n",
          detail: 'line 1: expected "9", got "8"',
        },
      ],
    });
  });

  it("verifier given a program over the time limit kills its process group and reports TLE", async () => {
    // Act: the fake leaves a child with the pipes open, so this only ends if
    // the whole group is killed.
    const report = await setup({ limits: { runMs: 500 } }).verifier.verify({
      code: "// run: hang\n",
      samples: [SEVEN],
      compiler: COMPILER,
    });

    // Assert
    expect(report).toMatchObject({
      samples: [{ status: "TLE", detail: "stopped at the local time limit of 500 ms" }],
    });
  });

  it("verifier given too much output caps it and never passes the sample", async () => {
    // Act: what fits under the cap would match the expected output.
    const report = await setup({ limits: { outputBytes: 100 } }).verifier.verify({
      code: "// run: flood\n",
      samples: [SEVEN],
      compiler: COMPILER,
    });

    // Assert
    expect(report).toMatchObject({
      samples: [{ status: "WA", detail: "the output is over the limit of 100 bytes" }],
    });
  });

  it("verifier given no samples only compiles", async () => {
    // Arrange
    const { verifier, calls } = setup();

    // Act
    const report = await verifier.verify({
      code: "// run: echo\n",
      samples: [],
      compiler: COMPILER,
    });

    // Assert
    expect(report).toEqual({ status: "ran", compiler: COMPILER, warnings: null, samples: [] });
    expect(calls()).toHaveLength(1);
  });

  it("verifier removes its temporary folder", async () => {
    // Arrange
    const { verifier, calls } = setup();

    // Act
    await verifier.probe();
    await verifier.verify({ code: "// run: echo\n", samples: [SEVEN], compiler: COMPILER });

    // Assert
    const folders = calls().map((c) => c.work);
    expect(folders.every((f) => f.startsWith(tmpdir()))).toBe(true);
    expect(folders.filter((f) => existsSync(f))).toEqual([]);
  });

  it("verifier probe without the sandbox or the compiler says why", async () => {
    // Act
    const absent = await setup({ bwrap: "/nonexistent/bwrap" }).verifier.probe();
    const blocked = await setup({ cxx: "blocked-g++" }).verifier.probe();
    const noCompiler = await setup({ cxx: "missing-g++" }).verifier.probe();

    // Assert
    expect(absent).toMatchObject({ ok: false, reason: "no-sandbox" });
    expect(absent).toHaveProperty("detail", expect.stringContaining("/nonexistent/bwrap"));
    expect(blocked).toMatchObject({ ok: false, reason: "no-sandbox" });
    expect(blocked).toHaveProperty("detail", expect.stringContaining("No permissions"));
    expect(noCompiler).toMatchObject({ ok: false, reason: "no-compiler" });
    expect(noCompiler).toHaveProperty("detail", expect.stringContaining("missing-g++"));
  });
});
