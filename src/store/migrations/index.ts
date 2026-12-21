import type { Migration } from "kysely/migration";
import { initial } from "./0001-initial.ts";
import { problemLookup } from "./0002-problem-lookup.ts";
import { agentRunItem } from "./0003-agent-run-item.ts";
import { catalogProblem } from "./0004-catalog-problem.ts";
import { difficultyEstimate } from "./0005-difficulty-estimate.ts";
import { capture } from "./0006-capture.ts";
import { review } from "./0007-review.ts";
import { peerBenchmark } from "./0008-peer-benchmark.ts";

/** Every migration, in order. Names never change once released. */
export const MIGRATIONS: Record<string, Migration> = {
  "0001-initial": initial,
  "0002-problem-lookup": problemLookup,
  "0003-agent-run-item": agentRunItem,
  "0004-catalog-problem": catalogProblem,
  "0005-difficulty-estimate": difficultyEstimate,
  "0006-capture": capture,
  "0007-review": review,
  "0008-peer-benchmark": peerBenchmark,
};
