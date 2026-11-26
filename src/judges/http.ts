import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { isoNow, type Clock } from "../core/clock.ts";

// The network layers of the judge clients (ADR-T04-1): a raw GET, a polite
// client (interval per host, retries) and a disk cache. Tests swap the raw GET
// for recorded fixtures; the real one lives in fetch.ts.

export interface HttpResponse {
  status: number;
  body: string;
}

/** Method, headers and body of a request; a plain GET by default. */
export interface RequestOptions {
  method?: "GET" | "POST";
  headers?: Readonly<Record<string, string>>;
  body?: string;
}

/** One raw request. Rejects on a network failure, resolves on any HTTP status. */
export type HttpGet = (
  url: string,
  options: RequestOptions & { timeoutMs: number },
) => Promise<HttpResponse>;

/** Waits `ms` milliseconds. */
export type Sleep = (ms: number) => Promise<void>;

/** What the judge clients use: the body of a successful GET. */
export interface JudgeHttp {
  getText(url: string, options?: RequestOptions): Promise<string>;
}

/** A non-2xx answer that is not worth retrying (or still failing after the retries). */
export class HttpStatusError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
  ) {
    super(`HTTP ${status} from ${url}`);
    this.name = "HttpStatusError";
  }
}

/** Minimum time between two requests to the same host (ADR-T04-1). */
export const HOST_INTERVALS_MS: Readonly<Record<string, number>> = {
  "codeforces.com": 2000,
  "kenkoooo.com": 1000,
  "cses.fi": 1000,
  "api.judge.gempro.group": 1000,
};

export interface PoliteOptions {
  get: HttpGet;
  clock: Clock;
  sleep: Sleep;
  /** Per host; hosts not listed have no interval. */
  intervalsMs?: Readonly<Record<string, number>>;
  timeoutMs?: number;
  retries?: number;
  /** The first wait before a retry; each next one doubles. */
  backoffMs?: number;
}

export function politeClient(options: PoliteOptions): JudgeHttp {
  const { get, clock, sleep } = options;
  const intervals = options.intervalsMs ?? HOST_INTERVALS_MS;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const retries = options.retries ?? 3;
  const backoffMs = options.backoffMs ?? 2000;
  const lastStart = new Map<string, number>();

  async function once(url: string, request: RequestOptions): Promise<HttpResponse> {
    const host = new URL(url).hostname;
    const previous = lastStart.get(host);
    const wait = previous === undefined ? 0 : previous + (intervals[host] ?? 0) - clock.now();
    if (wait > 0) await sleep(wait);
    lastStart.set(host, clock.now());
    return get(url, { timeoutMs, ...request });
  }

  const retryable = (status: number) => status === 429 || status >= 500;

  return {
    async getText(url, request = {}) {
      for (let attempt = 0; ; attempt++) {
        let failure: Error;
        try {
          const response = await once(url, request);
          if (response.status >= 200 && response.status < 300) return response.body;
          failure = new HttpStatusError(url, response.status);
          if (!retryable(response.status)) throw failure;
        } catch (error) {
          // A network failure is retried like a 5xx; a final status is not.
          if (error instanceof HttpStatusError && !retryable(error.status)) throw error;
          failure = error as Error;
        }
        if (attempt >= retries) throw failure;
        await sleep(backoffMs * 2 ** attempt);
      }
    },
  };
}

export interface CacheOptions {
  dir: string;
  clock: Clock;
  maxAgeMs: (url: string) => number;
  refresh?: boolean;
}

const CacheEntry = z.object({ url: z.string(), fetchedAt: z.string(), body: z.string() });

/** `<dir>/<host>/<sha256 of the url>.json`. */
export function cachePath(dir: string, url: string): string {
  const digest = createHash("sha256").update(url).digest("hex");
  return join(dir, new URL(url).hostname, `${digest}.json`);
}

function readEntry(file: string): z.infer<typeof CacheEntry> | null {
  try {
    const parsed = CacheEntry.safeParse(JSON.parse(readFileSync(file, "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function cachedClient(inner: JudgeHttp, options: CacheOptions): JudgeHttp {
  const { dir, clock, maxAgeMs } = options;
  return {
    async getText(url, request = {}) {
      // A POST (a login) is never cached: its answer may hold a token.
      if (request.method === "POST") return inner.getText(url, request);
      const file = cachePath(dir, url);
      if (options.refresh !== true) {
        const entry = readEntry(file);
        if (entry?.url === url && clock.now() - Date.parse(entry.fetchedAt) <= maxAgeMs(url)) {
          return entry.body;
        }
      }
      const body = await inner.getText(url, request);
      mkdirSync(dirname(file), { recursive: true });
      // Written whole and renamed, so a crash never leaves half a file.
      const temporary = `${file}.tmp`;
      writeFileSync(temporary, JSON.stringify({ url, fetchedAt: isoNow(clock), body }));
      renameSync(temporary, file);
      return body;
    },
  };
}

const HOUR_MS = 3_600_000;

/** One hour for the user's own data, a day for catalogs (ADR-T04-1). */
export function judgeMaxAgeMs(url: string): number {
  const path = new URL(url).pathname;
  const userData = /\/user\.(?:status|rating)$|\/user\/submissions$/.test(path);
  return userData ? HOUR_MS : 24 * HOUR_MS;
}
