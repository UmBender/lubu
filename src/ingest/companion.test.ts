import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { COMPANION_URLS } from "../../tests/fixtures/companion.ts";
import { cpp, hermeticGitEnv } from "../../tests/fixtures/comp-repo.ts";
import { createPendingComp, put } from "../../tests/fixtures/pending-comp.ts";
import { pendingChanges } from "./committer.ts";
import {
  handleCompanionRequest,
  targetForCompanion,
  writeCompanionProblem,
  type CompanionPayload,
} from "./companion.ts";
import { loadImportRules } from "./config.ts";
import { readmeLink } from "./identity.ts";

const dirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const RULES = loadImportRules();

function samplePayload(overrides: Partial<CompanionPayload> = {}): CompanionPayload {
  return {
    name: "A. Sample Problem",
    group: "Codeforces - Educational Round 197",
    url: COMPANION_URLS.cfContest,
    tests: [
      { input: "2\n1 2\n", output: "3\n" },
      { input: "1\n5\n", output: "5\n" },
    ],
    ...overrides,
  };
}

describe("companion", () => {
  it("companion target given judge URLs maps to L8 contest or question folders", () => {
    // Act & Assert
    expect(targetForCompanion(COMPANION_URLS.cfContest, "C1. Foo")).toEqual({
      unit: "contest/cf/2293",
      problem: "c1",
    });
    expect(targetForCompanion(COMPANION_URLS.cfProblemset, "A. Bar")).toEqual({
      unit: "questions/bar",
      problem: "main",
    });
    expect(targetForCompanion(COMPANION_URLS.cfGym, "B. Gym")).toEqual({
      unit: "contest/cf/105000",
      problem: "b",
    });
    expect(targetForCompanion(COMPANION_URLS.atcoderTask, "E - Tree")).toEqual({
      unit: "contest/atcoder/abc488",
      problem: "e",
    });
    expect(targetForCompanion(COMPANION_URLS.codechefContest, "Inc Mex")).toEqual({
      unit: "contest/codechef/START268B",
      problem: "INCMEX",
    });
    expect(targetForCompanion(COMPANION_URLS.codechefPractice, "Mix Valve")).toEqual({
      unit: "questions/mixvalve",
      problem: "main",
    });
    expect(targetForCompanion(COMPANION_URLS.csesTask, "Advertisement")).toEqual({
      unit: "questions/advertisement",
      problem: "main",
    });
    expect(targetForCompanion(COMPANION_URLS.other, "Weird Problem!")).toEqual({
      unit: "questions/weird_problem",
      problem: "main",
    });
  });

  it("companion writer saves numbered samples and creates writeup template once", () => {
    // Arrange
    const repo = tempDir("lubu-comp-companion-");
    const payload = samplePayload({ url: COMPANION_URLS.codechefContest });

    // Act
    const saved = writeCompanionProblem(repo, payload);

    // Assert
    expect(saved.unit).toBe("contest/codechef/START268B");
    expect(saved.problem).toBe("INCMEX");
    expect(saved.sampleCount).toBe(2);
    expect(saved.writeupCreated).toBe(true);
    expect(readFileSync(join(repo, "contest/codechef/START268B/samples/INCMEX/1.in"), "utf8")).toBe(
      "2\n1 2\n",
    );
    expect(
      readFileSync(join(repo, "contest/codechef/START268B/samples/INCMEX/1.out"), "utf8"),
    ).toBe("3\n");
    expect(readFileSync(join(repo, "contest/codechef/START268B/samples/INCMEX/2.in"), "utf8")).toBe(
      "1\n5\n",
    );
    expect(
      readFileSync(join(repo, "contest/codechef/START268B/samples/INCMEX/2.out"), "utf8"),
    ).toBe("5\n");
    const writeup = readFileSync(join(repo, "contest/codechef/START268B/writeup.md"), "utf8");
    expect(writeup).toContain("video:");
    expect(existsSync(join(repo, "contest/codechef/START268B/INCMEX.cpp"))).toBe(false);
  });

  it("companion writer keeps existing writeup.md and solution files untouched", () => {
    // Arrange
    const repo = tempDir("lubu-comp-companion-keep-");
    const unitDir = join(repo, "contest/cf/2293");
    writeCompanionProblem(repo, samplePayload());
    writeFileSync(join(unitDir, "writeup.md"), "---\nvideo: https://example.org/my-video\n---\n");
    writeFileSync(join(unitDir, "c1.cpp"), "// my solution\n");

    // Act
    const second = writeCompanionProblem(repo, samplePayload());

    // Assert
    expect(second.writeupCreated).toBe(false);
    expect(readFileSync(join(unitDir, "writeup.md"), "utf8")).toContain(
      "https://example.org/my-video",
    );
    expect(readFileSync(join(unitDir, "c1.cpp"), "utf8")).toBe("// my solution\n");
  });

  it("companion target given a codeforces problemset link strips the letter from the slug", () => {
    // Act
    const got = targetForCompanion(COMPANION_URLS.cfProblemset, "C. Two Movies");

    // Assert
    expect(got).toEqual({ unit: "questions/two_movies", problem: "main" });
  });

  it("companion target in question mode sends every judge to a question folder", () => {
    // Arrange
    const q = { question: true };

    // Act & Assert
    expect(targetForCompanion(COMPANION_URLS.cfContest, "C1. Two Movies", q)).toEqual({
      unit: "questions/two_movies",
      problem: "main",
    });
    expect(targetForCompanion(COMPANION_URLS.cfGym, "B. Gym Thing", q)).toEqual({
      unit: "questions/gym_thing",
      problem: "main",
    });
    expect(targetForCompanion(COMPANION_URLS.atcoderTask, "E - Tree Walk", q)).toEqual({
      unit: "questions/tree_walk",
      problem: "main",
    });
    expect(targetForCompanion(COMPANION_URLS.codechefContest, "Inc Mex", q)).toEqual({
      unit: "questions/inc_mex",
      problem: "main",
    });
    expect(targetForCompanion(COMPANION_URLS.csesTask, "Advertisement", q)).toEqual({
      unit: "questions/advertisement",
      problem: "main",
    });
    expect(targetForCompanion(COMPANION_URLS.cfContest, "C1. Foo", { question: false })).toEqual({
      unit: "contest/cf/2293",
      problem: "c1",
    });
  });

  it("companion writer in a question folder creates the readme once and no writeup", () => {
    // Arrange
    const repo = tempDir("lubu-comp-companion-question-");
    const payload = samplePayload({ name: "C1. Two Movies" });

    // Act
    const first = writeCompanionProblem(repo, payload, { question: true });
    const unitDir = join(repo, "questions/two_movies");
    writeFileSync(
      join(unitDir, "README.md"),
      readFileSync(join(unitDir, "README.md"), "utf8") + "my notes\n",
    );
    const second = writeCompanionProblem(repo, payload, { question: true });
    const contest = writeCompanionProblem(repo, samplePayload());

    // Assert
    expect(first.unit).toBe("questions/two_movies");
    expect(first.readmeCreated).toBe(true);
    expect(first.writeupCreated).toBe(false);
    expect(second.readmeCreated).toBe(false);
    const readme = readFileSync(join(unitDir, "README.md"), "utf8");
    expect(readme.startsWith("# Two Movies\n")).toBe(true);
    expect(readme).toContain(`refs: "${COMPANION_URLS.cfContest}"`);
    expect(readme).toContain("## Solução");
    expect(readme).toContain("my notes");
    expect(readmeLink(readme)).toBe(COMPANION_URLS.cfContest);
    expect(existsSync(join(unitDir, "writeup.md"))).toBe(false);
    expect(readFileSync(join(unitDir, "samples/main/2.in"), "utf8")).toBe("1\n5\n");
    expect(contest.readmeCreated).toBe(false);
    expect(existsSync(join(repo, "contest/cf/2293/README.md"))).toBe(false);
  });

  it("companion request handler given a question folder of another problem rejects it untouched", () => {
    // Arrange
    const repo = tempDir("lubu-comp-companion-clash-");
    const unitDir = join(repo, "questions/two_movies");
    writeCompanionProblem(
      repo,
      samplePayload({ name: "C. Two Movies", url: COMPANION_URLS.cfProblemset }),
    );
    const body = JSON.stringify(
      samplePayload({
        name: "Two Movies",
        url: COMPANION_URLS.csesTask,
        tests: [{ input: "9\n", output: "9\n" }],
      }),
    );

    // Act
    const res = handleCompanionRequest(repo, body, { question: true });

    // Assert
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
      expect(res.error).toContain("questions/two_movies");
      expect(res.error).toContain(COMPANION_URLS.cfProblemset);
    }
    expect(readFileSync(join(unitDir, "samples/main/1.in"), "utf8")).toBe("2\n1 2\n");
    expect(readFileSync(join(unitDir, "README.md"), "utf8")).toContain(COMPANION_URLS.cfProblemset);
  });

  it("companion writer creates an empty sketch.draw once in contest and question folders", () => {
    // Arrange
    const repo = tempDir("lubu-comp-companion-sketch-");
    const contestDir = join(repo, "contest/cf/2293");

    // Act
    const contest = writeCompanionProblem(repo, samplePayload());
    writeFileSync(join(contestDir, "sketch.draw"), '{"shapes":[1]}');
    writeFileSync(join(contestDir, "notes.draw"), "old");
    const again = writeCompanionProblem(repo, samplePayload());
    const question = writeCompanionProblem(repo, samplePayload({ name: "A. Solo" }), {
      question: true,
    });

    // Assert
    expect(contest.sketchCreated).toBe(true);
    expect(again.sketchCreated).toBe(false);
    expect(readFileSync(join(contestDir, "sketch.draw"), "utf8")).toBe('{"shapes":[1]}');
    expect(readFileSync(join(contestDir, "notes.draw"), "utf8")).toBe("old");
    expect(question.sketchCreated).toBe(true);
    expect(readFileSync(join(repo, "questions/solo/sketch.draw"), "utf8")).toBe("");
  });

  it("companion request handler rejects invalid JSON and schema violations with 400", () => {
    // Arrange
    const repo = tempDir("lubu-comp-companion-req-");

    // Act
    const badJson = handleCompanionRequest(repo, "{not-json");
    const badSchema = handleCompanionRequest(repo, JSON.stringify({ name: "x" }));
    const valid = handleCompanionRequest(repo, JSON.stringify(samplePayload()));

    // Assert
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.status).toBe(400);
    expect(badSchema.ok).toBe(false);
    if (!badSchema.ok) expect(badSchema.status).toBe(400);
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.saved.unit).toBe("contest/cf/2293");
  });

  it("pending changes keeps sample files out while committing solution and writeup", () => {
    // Arrange
    const repo = tempDir("lubu-comp-companion-commit-");
    createPendingComp(repo);
    writeCompanionProblem(repo, samplePayload({ url: COMPANION_URLS.codechefContest }));
    put(repo, "contest/codechef/START268B/INCMEX.cpp", cpp("incmex"));
    put(repo, "contest/codechef/START268B/writeup.md", "---\nvideo:\n---\n\nGreedy on mex.\n");

    // Act
    const changes = pendingChanges(repo, hermeticGitEnv(), RULES);
    const unit = changes.units.find((u) => u.unit === "contest/codechef/START268B");

    // Assert
    expect(unit?.files).toEqual([
      "contest/codechef/START268B/INCMEX.cpp",
      "contest/codechef/START268B/writeup.md",
    ]);
    expect(changes.leftOut.map((f) => f.path)).toContain(
      "contest/codechef/START268B/samples/INCMEX/1.in",
    );
    expect(changes.leftOut).toContainEqual({
      path: "contest/codechef/START268B/sketch.draw",
      reason: "default draw: only the template",
    });
  });
});
