import type { HttpGet, Sleep } from "./http.ts";

// The real network, wired only by src/cli/main.ts. Tests use recorded
// fixtures instead (tests/fixtures/judges.ts), so this file is outside the
// coverage, like main.ts (ADR-T04-1).

const USER_AGENT = "lubu (local study tool)";

/** A request with Node's fetch and a timeout. */
export const fetchGet: HttpGet = async (url, { timeoutMs, method, headers, body }) => {
  const response = await fetch(url, {
    method: method ?? "GET",
    headers: { "user-agent": USER_AGENT, "accept-encoding": "gzip", ...headers },
    ...(body === undefined ? {} : { body }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { status: response.status, body: await response.text() };
};

/** A real wait. */
export const realSleep: Sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
