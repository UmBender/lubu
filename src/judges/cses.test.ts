import { describe, expect, it } from "vitest";
import { fixtureHttp, fixtureText } from "../../tests/fixtures/judges.ts";
import { csesApi, parseCsesList, parseCsesSolvers } from "./cses.ts";

describe("cses list", () => {
  it("cses parser given the recorded list returns code, name and category", () => {
    // Arrange
    const html = fixtureText("cses/problemset.html");

    // Act
    const tasks = parseCsesList(html);

    // Assert
    expect(tasks[0]).toEqual({
      code: "1068",
      name: "Weird Algorithm",
      category: "Introductory Problems",
    });
    expect(tasks).toContainEqual({
      code: "1132",
      name: "Tree Distances I",
      category: "Tree Algorithms",
    });
    expect(tasks).toContainEqual({
      code: "2181",
      name: "Counting Tilings",
      category: "Dynamic Programming",
    });
    expect(new Set(tasks.map((t) => t.category)).size).toBe(18);
  });

  it("cses parser ignores the general section", () => {
    // Arrange
    const html = fixtureText("cses/problemset.html");

    // Act
    const tasks = parseCsesList(html);

    // Assert
    expect(tasks.some((t) => t.category === "General")).toBe(false);
    expect(tasks.some((t) => t.name === "Introduction")).toBe(false);
  });

  it("cses parser given a page without tasks returns nothing", () => {
    // Act and Assert
    expect(parseCsesList("<html><body><h2>General</h2></body></html>")).toEqual([]);
  });

  it("cses client fetches and parses the list", async () => {
    // Arrange
    const http = fixtureHttp();

    // Act
    const tasks = await csesApi(http).tasks();

    // Assert
    expect(tasks.find((t) => t.name === "Two Knights")?.code).toBe("1072");
    expect(http.calls).toHaveLength(1);
  });

  it("cses list given task details returns the solver counts", () => {
    // Arrange
    const html = fixtureText("cses/problemset.html");

    // Act
    const solvers = parseCsesSolvers(html);

    // Assert
    expect(solvers.size).toBe(60);
    expect(solvers.get("1068")).toBe(184992);
    expect(solvers.get("1072")).toBe(62728);
  });

  it("cses list given a task without details leaves its solver count out", () => {
    // Arrange
    const html =
      '<h2>Intro</h2><ul class="task-list"><li class="task"><a href="/problemset/task/1">A</a>' +
      '<li class="task"><a href="/problemset/task/2">B</a><span class="detail">7 / 9</span></ul>';

    // Act
    const solvers = parseCsesSolvers(html);

    // Assert
    expect([...solvers]).toEqual([["2", 7]]);
  });

  it("cses client catalog fetches the list once with tasks and solvers", async () => {
    // Arrange
    const http = fixtureHttp();

    // Act
    const catalog = await csesApi(http).catalog();

    // Assert
    expect(catalog.tasks).toHaveLength(60);
    expect(catalog.solvers.get("1068")).toBe(184992);
    expect(http.calls).toHaveLength(1);
  });
});
