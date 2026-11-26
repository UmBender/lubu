import type { Clock } from "../core/clock.ts";

// The network layers of the judge clients (ADR-T04-1): a raw GET, a polite
// client (interval per host, retries) and a disk cache. Tests swap the raw GET
// for recorded fixtures; the real one lives in fetch.ts.

export interface HttpResponse {
  status: number;
  body: string;
}

/** One raw GET. Rejects on a network failure, resolves on any HTTP status. */
export type HttpGet = (url: string, options: { timeoutMs: number }) => Promise<HttpResponse>;

/** Waits `ms` milliseconds. */
export type Sleep = (ms: number) => Promise<void>;

/** What the judge clients use: the body of a successful GET. */
export interface JudgeHttp {
  getText(url: string): Promise<string>;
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
  void options;
  throw new Error("todo");
}

export interface CacheOptions {
  dir: string;
  clock: Clock;
  maxAgeMs: (url: string) => number;
  refresh?: boolean;
}

/** `<dir>/<host>/<sha256 of the url>.json`. */
export function cachePath(dir: string, url: string): string {
  void dir;
  void url;
  throw new Error("todo");
}

export function cachedClient(inner: JudgeHttp, options: CacheOptions): JudgeHttp {
  void inner;
  void options;
  throw new Error("todo");
}

/** One hour for the user's own data, a day for catalogs (ADR-T04-1). */
export function judgeMaxAgeMs(url: string): number {
  void url;
  throw new Error("todo");
}
