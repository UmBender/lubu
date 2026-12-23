import { CommanderError } from "commander";
import { describe, expect, it } from "vitest";
import { fixtureGet } from "../../tests/fixtures/judges.ts";
import type { AgentResult, AgentRunner } from "../agents/runner.ts";
import { fixedClock } from "../core/clock.ts";
import { buildProgram, type ProgramDeps } from "./program.ts";

const NOOP_RUNNER: AgentRunner = {
  agent: "agy",
  run<T>(): Promise<AgentResult<T>> {
    return Promise.resolve({ status: "invalid-output", raw: "", error: "unused" });
  },
};

const DEPS: ProgramDeps = {
  clock: fixedClock(Date.UTC(2026, 10, 26)),
  env: {},
  cwd: "/",
  judgeGet: fixtureGet(),
  sleep: () => Promise.resolve(),
  runner: NOOP_RUNNER,
};

function run(args: string[]): { out: string; err: string; code: number } {
  const io = { out: "", err: "" };
  const program = buildProgram({ out: (t) => (io.out += t), err: (t) => (io.err += t) }, DEPS);
  try {
    program.parse(args, { from: "user" });
    return { ...io, code: 0 };
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    return { ...io, code: error.exitCode };
  }
}

describe("lubu help eval", () => {
  it("help eval lists an example for each hint level", () => {
    // Act
    const res = run(["help", "eval"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("lubu eval cf:2293B --hint 1");
    expect(res.out).toContain("lubu eval cf:2293B --hint 2");
    expect(res.out).toContain("lubu eval cf:2293B --hint 3");
    expect(res.out).toMatch(/never.*code/i);
  });

  it("help eval explains the local check and --no-verify", () => {
    // Act
    const res = run(["help", "eval"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("lubu eval cf:2293B --no-verify");
    for (const word of ["bwrap", "samples/<problem>/", "LUBU_CXX_BIN", "LUBU_BWRAP_BIN"]) {
      expect(res.out).toContain(word);
    }
  });

  it("help eval explains --stress and its limits", () => {
    // Act
    const res = run(["help", "eval"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("lubu eval cf:2293B --stress");
    for (const word of ["counterexample", "brute force", "WA, RE or TLE", "500 cases", "seed"]) {
      expect(res.out).toContain(word);
    }
  });
});

describe("lubu help", () => {
  it("help without arguments prints commands and guides", () => {
    // Act
    const viaCmd = run(["help"]);
    const viaFlag = run(["--help"]);

    // Assert
    expect(viaCmd.code).toBe(0);
    expect(viaCmd.err).toBe("");
    expect(viaCmd.out).toContain("Commands:");
    expect(viaCmd.out).toContain("Guides:");
    expect(viaCmd.out).toContain("contest");
    expect(viaCmd.out).toContain("question");
    expect(viaCmd.out).toContain("study");
    expect(viaCmd.out).toContain("vim");
    expect(viaCmd.out).toContain("lubu help <command|guide>");
    expect(viaFlag.code).toBe(0);
    expect(viaFlag.out).toBe(viaCmd.out);
  });

  it("help for each command includes usage and examples matching --help", () => {
    // Arrange
    const commands: string[][] = [
      ["contest"],
      ["contest", "start"],
      ["contest", "stop"],
      ["submit"],
      ["commit"],
      ["eval"],
      ["listen"],
      ["sync"],
      ["sync", "judges"],
      ["sync", "gempro"],
      ["import"],
      ["import", "comp"],
      ["log"],
      ["review"],
      ["taxonomy"],
      ["classify"],
      ["skills"],
      ["plan"],
      ["estimate"],
      ["notes"],
      ["vault"],
      ["vault", "export"],
      ["fix"],
      ["fix", "list"],
      ["fix", "resolve"],
      ["fix", "label"],
    ];

    // Act and Assert
    for (const path of commands) {
      const viaHelp = run(["help", ...path]);
      const viaFlag = run([...path, "--help"]);
      expect(viaHelp.code, path.join(" ")).toBe(0);
      expect(viaHelp.err, path.join(" ")).toBe("");
      expect(viaHelp.out, path.join(" ")).toBe(viaFlag.out);
      expect(viaHelp.out, path.join(" ")).toContain("Examples:");
    }
  });

  it("help notes shows --missing and the notes key", () => {
    // Act
    const result = run(["help", "notes"]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toContain("lubu notes --missing");
    expect(result.out).toContain("--min-evidence");
    expect(result.out).toContain("--dimension");
    expect(result.out).toContain("notes: ~/");
    expect(result.out).toContain("lubu:");
    expect(result.out).toContain("only reads");
  });

  it("help vault and help vault export show examples and flags", () => {
    // Act
    const vault = run(["help", "vault"]);
    const exp = run(["help", "vault", "export"]);

    // Assert
    expect(vault.code).toBe(0);
    expect(vault.out).toContain("lubu vault export --analyses");
    expect(vault.out).toContain("lubu vault export --proposals");
    expect(exp.code).toBe(0);
    expect(exp.out).toContain("lubu vault export --analyses");
    expect(exp.out).toContain("lubu vault export --proposals");
    expect(exp.out).toContain("--problem");
    expect(exp.out).toContain("--dry-run");
    expect(exp.out).toContain("Análises/");
    expect(exp.out).toContain("Propostas/");
  });

  it("help plan mentions proposal notes in the vault", () => {
    // Act
    const plan = run(["help", "plan"]);

    // Assert
    expect(plan.code).toBe(0);
    expect(plan.out).toContain("Propostas/");
    expect(plan.out).toContain("lubu vault export --proposals");
  });

  it("help vault, help vault export and help skills document --notes and notes_block", () => {
    // Act
    const vault = run(["help", "vault"]);
    const exp = run(["help", "vault", "export"]);
    const skills = run(["help", "skills"]);

    // Assert
    expect(vault.code).toBe(0);
    expect(vault.out).toContain("lubu vault export --notes");
    expect(exp.code).toBe(0);
    expect(exp.out).toContain("lubu vault export --notes");
    expect(exp.out).toContain("<!-- lubu:start -->");
    expect(exp.out).toContain("<!-- lubu:end -->");
    expect(exp.out).toContain("notes_block");
    expect(skills.code).toBe(0);
    expect(skills.out).toContain("notes_block.auto");
  });

  it("help review shows the targets, the reasons and that it only reads", () => {
    // Act
    const res = run(["help", "review"]);

    // Assert
    expect(res.code).toBe(0);
    for (const word of [
      "lubu review --list",
      "lubu review cf:2154 --list",
      "lubu review cf:2154B --list",
      "live or virtual",
      "without cause",
      "not captured",
      "verdict differs",
      "only reads",
    ]) {
      expect(res.out).toContain(word);
    }
  });

  it("help review shows the interactive mode, --attempt and --cause", () => {
    const res = run(["help", "review"]);

    expect(res.code).toBe(0);
    for (const word of [
      "lubu review\n",
      "lubu review --attempt 42 --cause",
      "--cause",
      "--note",
      "pit-",
      "Enter",
      "?",
    ]) {
      expect(res.out).toContain(word);
    }
  });

  it("help review shows --fix, AC without fix and default acceptance", () => {
    const res = run(["help", "review"]);

    expect(res.code).toBe(0);
    for (const word of ["lubu review --attempt 43 --fix", "--fix", "AC without fix", "="]) {
      expect(res.out).toContain(word);
    }
  });

  it("help review shows --recall, --remembered, --forgot and examples", () => {
    const res = run(["help", "review"]);

    expect(res.code).toBe(0);
    for (const word of [
      "lubu review --recall 7",
      "lubu review --recall 7 --remembered",
      "lubu review --recall 7 --forgot",
      "--recall",
      "--remembered",
      "--forgot",
      "y/s",
    ]) {
      expect(res.out).toContain(word);
    }
  });

  it("help study mentions lubu review --recall", () => {
    const res = run(["help", "study"]);

    expect(res.code).toBe(0);
    expect(res.out).toContain("lubu review --recall");
  });

  it("help contest mentions lubu review after contest stop", () => {
    const res = run(["help", "contest"]);
    const stopIndex = res.out.indexOf("lubu contest stop");
    const reviewIndex = res.out.indexOf("lubu review");

    expect(res.code).toBe(0);
    expect(stopIndex).toBeGreaterThan(-1);
    expect(reviewIndex).toBeGreaterThan(stopIndex);
  });

  it("help fix list shows its flags, the valid methods and that it only reads", () => {
    // Act
    const res = run(["help", "fix", "list"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("lubu fix list");
    expect(res.out).toContain("lubu fix list --site cf");
    expect(res.out).toContain("lubu fix list --method cses-name");
    for (const word of ["--site", "--method", "cf-round", "problem_lookup", "only reads"]) {
      expect(res.out).toContain(word);
    }
  });

  it("help fix resolve shows its arguments, --dry-run and that there is no undo", () => {
    // Act
    const res = run(["help", "fix", "resolve"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("lubu fix resolve local:");
    expect(res.out).toContain("--dry-run");
    for (const word of ["<local-id>", "<target>", "lubu-fix", "no undo", "lubu fix list"]) {
      expect(res.out).toContain(word);
    }
  });

  it("help fix resolve shows --write-override, --reason and --overrides", () => {
    // Act
    const res = run(["help", "fix", "resolve"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain(
      "lubu fix resolve local:cf-round-1065-div-3-a cf:2171A --write-override",
    );
    for (const word of ["--write-override", "--reason", "--overrides", "comp-overrides.yaml"]) {
      expect(res.out).toContain(word);
    }
  });

  it("help fix label shows its arguments, --secondary, --clear and the limits", () => {
    // Act
    const res = run(["help", "fix", "label"]);

    // Assert
    expect(res.code).toBe(0);
    expect(res.out).toContain("lubu fix label cf:2154B");
    expect(res.out).toContain("--secondary");
    expect(res.out).toContain("--clear");
    for (const word of ["<problem-id>", "manual", "replaces", "3 primaries", "ancestor"]) {
      expect(res.out).toContain(word);
    }
  });

  it("help fix lists resolve and label among the repair tools", () => {
    // Act
    const res = run(["help", "fix"]);

    // Assert
    expect(res.out).toContain("lubu fix resolve");
    expect(res.out).toContain("lubu fix label");
  });

  it("help contest start lists the sites with contest URL support", () => {
    const res = run(["help", "contest", "start"]);

    expect(res.code).toBe(0);
    for (const word of [
      "Codeforces",
      "AtCoder",
      "Gempro",
      "CodeChef",
      "DMOJ",
      "VJudge",
      "QOJ",
      "Kattis",
    ]) {
      expect(res.out).toContain(word);
    }
  });

  it("help contest explains live and virtual contest workflows", () => {
    // Act
    const result = run(["help", "contest"]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.out).toContain("lubu contest start");
    expect(result.out).toContain("atcoder:abc");
    expect(result.out).toContain("--virtual");
    expect(result.out).toContain(":Submit");
    expect(result.out).toContain("lubu contest stop");
    expect(result.out).toContain("lubu commit");
    expect(result.out).toContain("lubu sync judges");
  });

  it("help contest shows the L8 folder layout with a full example", () => {
    // Act
    const viaHelp = run(["help", "contest"]);
    const viaCmd = run(["contest", "--help"]);

    // Assert
    expect(viaHelp.out).toContain("contest/<site>/<contest>/<problem>.<ext>");
    expect(viaHelp.out).toContain("contest/cf/2297/a.cpp");
    expect(viaHelp.out).toContain("d1.cpp");
    expect(viaHelp.out).toContain("abc488");
    expect(viaHelp.out).toContain("samples/a/1.in");
    expect(viaHelp.out).toContain("writeup.md");
    expect(viaHelp.out).toContain("notes.draw");
    expect(viaHelp.out).toContain("brute.cpp");
    expect(viaHelp.out).toContain("mkdir -p ~/comp/contest/cf/2297");
    expect(viaHelp.out).toContain("lubu listen");
    expect(viaHelp.out).toMatch(/^ {2}0\. /m);
    expect(viaCmd.out).toContain("contest/<site>/<contest>/<problem>.<ext>");
  });

  it("help commit uses L8 paths in its contest examples", () => {
    // Act
    const result = run(["help", "commit"]);

    // Assert
    expect(result.out).toContain("lubu commit contest/cf/2154");
    expect(result.out).toContain("lubu commit contest/atcoder/abc380");
    expect(result.out).not.toMatch(/lubu commit (codeforces|atcoder)\//);
  });

  it("help listen shows the question flag", () => {
    // Act
    const result = run(["help", "listen"]);

    // Assert
    expect(result.out).toContain("--question");
    expect(result.out).toContain("lubu listen --question");
    expect(result.out).toContain("README.md");
    expect(result.out).toContain("sketch.draw");
  });

  it("help commit explains default notes and the video warning", () => {
    // Act
    const result = run(["help", "commit"]);

    // Assert
    expect(result.out).toContain("only the template");
    expect(result.out).toContain("empty *.draw");
    expect(result.out).toContain("has no video");
  });

  it("help commit says default notes are deleted after the commit", () => {
    // Act
    const result = run(["help", "commit"]);

    // Assert
    expect(result.out).toContain("deleted after the commit");
    expect(result.out).toContain("untracked");
  });

  it("help skills and the study guide show the pitfall dimension and the plan footer", () => {
    // Act
    const skills = run(["help", "skills"]);
    const plan = run(["help", "plan"]);
    const study = run(["help", "study"]);

    // Assert
    expect(skills.code).toBe(0);
    expect(skills.out).toContain("lubu skills --dimension pitfall");
    expect(skills.out).toContain("lubu eval");
    expect(plan.out).toContain("recurring pitfalls");
    expect(study.out).toContain("lubu skills --dimension pitfall");
  });

  it("help skills, plan and study say that causes from lubu review count too", () => {
    // Act
    const skills = run(["help", "skills"]);
    const plan = run(["help", "plan"]);
    const study = run(["help", "study"]);

    // Assert
    expect(skills.out).toContain("lubu review");
    expect(plan.out).toContain("lubu review");
    expect(study.out).toContain("lubu review");
  });

  it("help for standalone guides prints the workflow and exits zero", () => {
    // Act
    const question = run(["help", "question"]);
    const study = run(["help", "study"]);
    const vim = run(["help", "vim"]);

    // Assert
    expect(question.code).toBe(0);
    expect(question.err).toBe("");
    expect(question.out).toContain("lubu submit");
    expect(question.out).toContain("lubu commit");
    expect(question.out).toContain("README.md");
    expect(question.out).toContain("--problem");

    expect(study.code).toBe(0);
    expect(study.err).toBe("");
    expect(study.out).toContain("lubu sync judges");
    expect(study.out).toContain("lubu classify");
    expect(study.out).toContain("lubu estimate");
    expect(study.out).toContain("lubu skills");
    expect(study.out).toContain("lubu plan");

    expect(vim.code).toBe(0);
    expect(vim.err).toBe("");
    expect(vim.out).toContain(":Submit");
    expect(vim.out).toContain("--time");
    expect(vim.out).toContain("--submission");
  });

  it("help given an unknown topic exits non-zero and lists available topics", () => {
    // Act
    const unknown = run(["help", "nope"]);
    const badSub = run(["help", "contest", "nope"]);

    // Assert
    expect(unknown.code).not.toBe(0);
    expect(unknown.err).toContain('unknown help topic "nope"');
    expect(unknown.err).toContain("question");
    expect(unknown.err).toContain("contest");

    expect(badSub.code).not.toBe(0);
    expect(badSub.err).toContain('unknown help topic "contest nope"');
  });

  it("every registered CLI command has examples in lubu help", () => {
    const program = buildProgram({ out: () => {}, err: () => {} }, DEPS);
    const paths: string[][] = [];
    const walk = (cmd: typeof program, prefix: string[]) => {
      for (const sub of cmd.commands) {
        const next = [...prefix, sub.name()];
        if (next[0] === "help") continue;
        paths.push(next);
        walk(sub, next);
      }
    };
    walk(program, []);

    for (const path of paths) {
      const res = run(["help", ...path]);
      expect(res.code, path.join(" ")).toBe(0);
      expect(res.out, `${path.join(" ")} must document Examples: in src/cli/help.ts`).toContain(
        "Examples:",
      );
    }
  });
});
