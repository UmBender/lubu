import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { manualClock, type ManualClock } from "../core/clock.ts";
import {
  cachedClient,
  cachePath,
  HttpStatusError,
  judgeMaxAgeMs,
  politeClient,
  type HttpGet,
  type HttpResponse,
  type JudgeHttp,
  type Sleep,
} from "./http.ts";

const CF = "http://example.cf/api/problemset.problems";
const CF2 = "http://example.cf/api/contest.list?gym=false";
const OTHER = "http://example.ac/atcoder/resources/problems.json";
const START = Date.UTC(2026, 10, 26, 12);

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A sleep that moves the manual clock and remembers each wait. */
function recordingSleep(clock: ManualClock): { sleep: Sleep; waits: number[] } {
  const waits: number[] = [];
  return {
    waits,
    sleep: (ms) => {
      waits.push(ms);
      clock.advance(ms);
      return Promise.resolve();
    },
  };
}

/** A getter that answers with the given statuses in order (then 200). */
function scripted(statuses: (number | "network")[]): {
  get: HttpGet;
  calls: { url: string; timeoutMs: number }[];
} {
  const calls: { url: string; timeoutMs: number }[] = [];
  let n = 0;
  const get: HttpGet = (url, options) => {
    calls.push({ url, timeoutMs: options.timeoutMs });
    const status = statuses[n++] ?? 200;
    if (status === "network") return Promise.reject(new Error("socket hang up"));
    const response: HttpResponse = { status, body: `body ${n}` };
    return Promise.resolve(response);
  };
  return { get, calls };
}

describe("polite client", () => {
  it("polite client given two calls to the same host waits the minimum interval", async () => {
    // Arrange
    const clock = manualClock(START);
    const { sleep, waits } = recordingSleep(clock);
    const { get } = scripted([]);
    const http = politeClient({
      get,
      clock,
      sleep,
      intervalsMs: { "example.cf": 2000 },
    });

    // Act
    await http.getText(CF);
    clock.advance(500);
    await http.getText(CF2);
    await http.getText(OTHER);

    // Assert
    expect(waits).toEqual([1500]);
  });

  it("polite client given a 503 retries with doubling waits", async () => {
    // Arrange
    const clock = manualClock(START);
    const { sleep, waits } = recordingSleep(clock);
    const { get, calls } = scripted([503, 429, "network"]);
    const http = politeClient({ get, clock, sleep });

    // Act
    const body = await http.getText(CF);

    // Assert
    expect(body).toBe("body 4");
    expect(calls).toHaveLength(4);
    expect(waits).toEqual([2000, 4000, 8000]);
  });

  it("polite client given only failures gives up after three retries", async () => {
    // Arrange
    const clock = manualClock(START);
    const { sleep } = recordingSleep(clock);
    const { get, calls } = scripted([500, 500, 500, 500, 500]);
    const http = politeClient({ get, clock, sleep });

    // Act
    const result = http.getText(CF);

    // Assert
    await expect(result).rejects.toThrow(/500.*problemset\.problems/);
    expect(calls).toHaveLength(4);
  });

  it("polite client given a network failure on every try rethrows it", async () => {
    // Arrange
    const clock = manualClock(START);
    const { sleep } = recordingSleep(clock);
    const { get, calls } = scripted(["network", "network", "network", "network"]);
    const http = politeClient({ get, clock, sleep });

    // Act and Assert
    await expect(http.getText(CF)).rejects.toThrow("socket hang up");
    expect(calls).toHaveLength(4);
  });

  it("polite client given a 404 fails without retrying", async () => {
    // Arrange
    const clock = manualClock(START);
    const { sleep, waits } = recordingSleep(clock);
    const { get, calls } = scripted([404]);
    const http = politeClient({ get, clock, sleep });

    // Act
    const error: unknown = await http.getText(CF).catch((e: unknown) => e);

    // Assert
    expect(error).toBeInstanceOf(HttpStatusError);
    expect((error as HttpStatusError).status).toBe(404);
    expect((error as HttpStatusError).url).toBe(CF);
    expect(calls).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it("polite client passes method, headers and body to the getter", async () => {
    // Arrange
    const clock = manualClock(START);
    const { sleep } = recordingSleep(clock);
    const seen: Parameters<HttpGet>[1][] = [];
    const get: HttpGet = (_url, options) => {
      seen.push(options);
      return Promise.resolve({ status: 200, body: "{}" });
    };
    const http = politeClient({ get, clock, sleep });

    // Act
    await http.getText(CF, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"a":1}',
    });
    await http.getText(CF);

    // Assert
    expect(seen).toEqual([
      {
        timeoutMs: 60_000,
        method: "POST",
        headers: { "content-type": "application/json" },
        body: '{"a":1}',
      },
      { timeoutMs: 60_000 },
    ]);
  });

  it("polite client passes the timeout to the getter", async () => {
    // Arrange
    const clock = manualClock(START);
    const { sleep } = recordingSleep(clock);
    const { get, calls } = scripted([]);

    // Act
    await politeClient({ get, clock, sleep }).getText(CF);
    await politeClient({ get, clock, sleep, timeoutMs: 5000 }).getText(CF);

    // Assert
    expect(calls.map((c) => c.timeoutMs)).toEqual([60_000, 5000]);
  });
});

describe("cached client", () => {
  function setup(maxAgeMs = 1000, refresh = false) {
    const dir = mkdtempSync(join(tmpdir(), "lubu-cache-"));
    dirs.push(dir);
    const clock = manualClock(START);
    const calls: string[] = [];
    let n = 0;
    const inner: JudgeHttp = {
      getText: (url) => {
        calls.push(url);
        return Promise.resolve(`answer ${++n}`);
      },
    };
    const http = cachedClient(inner, { dir, clock, maxAgeMs: () => maxAgeMs, refresh });
    return { dir, clock, calls, http };
  }

  it("cached client within max age reads the disk", async () => {
    // Arrange
    const { clock, calls, http } = setup();

    // Act
    const first = await http.getText(CF);
    clock.advance(1000);
    const second = await http.getText(CF);

    // Assert
    expect(first).toBe("answer 1");
    expect(second).toBe("answer 1");
    expect(calls).toEqual([CF]);
  });

  it("cached client past max age fetches again", async () => {
    // Arrange
    const { clock, calls, http } = setup();

    // Act
    await http.getText(CF);
    clock.advance(1001);
    const second = await http.getText(CF);

    // Assert
    expect(second).toBe("answer 2");
    expect(calls).toEqual([CF, CF]);
  });

  it("cached client with refresh ignores the disk", async () => {
    // Arrange
    const { dir, clock } = setup();
    const warm = cachedClient(
      { getText: () => Promise.resolve("old") },
      { dir, clock, maxAgeMs: () => 1000 },
    );
    await warm.getText(CF);
    const fresh = cachedClient(
      { getText: () => Promise.resolve("new") },
      { dir, clock, maxAgeMs: () => 1000, refresh: true },
    );

    // Act
    const body = await fresh.getText(CF);
    const later = await warm.getText(CF);

    // Assert
    expect(body).toBe("new");
    expect(later).toBe("new");
  });

  it("cached client stores url and fetch date", async () => {
    // Arrange
    const { dir, http } = setup();

    // Act
    await http.getText(CF);

    // Assert
    const file = cachePath(dir, CF);
    expect(file.startsWith(join(dir, "example.cf"))).toBe(true);
    expect(existsSync(file)).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
      url: CF,
      fetchedAt: new Date(START).toISOString(),
      body: "answer 1",
    });
  });

  it("cached client never caches a post", async () => {
    // Arrange
    const { dir, calls, http } = setup();

    // Act
    const first = await http.getText(CF, { method: "POST", body: "secret" });
    const second = await http.getText(CF, { method: "POST", body: "secret" });

    // Assert
    expect([first, second]).toEqual(["answer 1", "answer 2"]);
    expect(calls).toEqual([CF, CF]);
    expect(existsSync(cachePath(dir, CF))).toBe(false);
  });

  it("cached client keeps the headers out of the cache file", async () => {
    // Arrange
    const { dir, http } = setup();

    // Act
    await http.getText(CF, { headers: { authorization: "Bearer very-secret" } });

    // Assert
    expect(readFileSync(cachePath(dir, CF), "utf8")).not.toContain("very-secret");
  });

  it("cached client given a failing fetch caches nothing", async () => {
    // Arrange
    const { dir, clock } = setup();
    const failing = cachedClient(
      { getText: () => Promise.reject(new Error("down")) },
      { dir, clock, maxAgeMs: () => 1000 },
    );

    // Act and Assert
    await expect(failing.getText(CF)).rejects.toThrow("down");
    expect(existsSync(cachePath(dir, CF))).toBe(false);
  });

  it("judge max age gives an hour to user data and a day to catalogs", () => {
    // Act and Assert
    expect(judgeMaxAgeMs("http://example.cf/api/user.status?handle=x")).toBe(3_600_000);
    expect(judgeMaxAgeMs("http://example.cf/api/user.rating?handle=x")).toBe(3_600_000);
    expect(judgeMaxAgeMs("http://example.ac/atcoder/atcoder-api/v3/user/submissions?user=x")).toBe(
      3_600_000,
    );
    expect(judgeMaxAgeMs(CF)).toBe(86_400_000);
    expect(judgeMaxAgeMs(OTHER)).toBe(86_400_000);
  });
});
