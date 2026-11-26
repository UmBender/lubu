import { describe, expect, it } from "vitest";
import { fixtureHttp, fixtureText } from "../../tests/fixtures/judges.ts";
import { csesApi, parseCsesList } from "./cses.ts";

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
});
