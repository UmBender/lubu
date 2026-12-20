import type { PlanCandidate } from "./types.ts";

// Short, deterministic justification citing the skill model numbers (ADR-T10-1).

const r = (x: number) => String(Math.round(x));

export function formatReason(candidate: PlanCandidate): string {
  switch (candidate.kind) {
    case "upsolve": {
      const delta = candidate.rating - Math.round(candidate.contestEstimate);
      const signed = delta >= 0 ? `+${delta}` : String(delta);
      const when =
        candidate.participatedAt === null
          ? candidate.mode
          : `${candidate.mode} on ${candidate.participatedAt.slice(0, 10)}`;
      return `upsolve of ${candidate.contestName} (${when}); rating ${candidate.rating} = contest estimate ${signed}`;
    }
    case "weak-topic": {
      const parent = candidate.parentId ?? "global";
      const ratingPart =
        candidate.source === "cses"
          ? `est. CSES rating ${candidate.rating} (target ${candidate.target})`
          : `rating ${candidate.rating} (target ${candidate.target})`;
      return `${candidate.nodeId} ${r(candidate.nodeValue)} ± ${r(candidate.nodeUncertainty)} (${candidate.evidence} problems), ${candidate.sigmaBelow.toFixed(1)}σ below ${parent} (${r(candidate.parentValue)}); ${ratingPart}`;
    }
    case "review": {
      const causes: string[] = [];
      if (candidate.failuresBeforeAc > 0) {
        causes.push(
          `${candidate.failuresBeforeAc} ${candidate.failuresBeforeAc === 1 ? "failure" : "failures"} before AC`,
        );
      }
      if (candidate.slow !== null) {
        const { minutes, thresholdMinutes } = candidate.slow;
        causes.push(`slow solve (${r(minutes)} min, own p75 ${r(thresholdMinutes)} min)`);
      }
      const recallPart =
        candidate.lastRecall !== undefined && candidate.lastRecall !== null
          ? `; last recall: ${candidate.lastRecall.result} on ${candidate.lastRecall.at.slice(0, 10)}`
          : "";
      return `review (${candidate.intervalDays}d after ${candidate.lastAcAt.slice(0, 10)}): ${causes.join(", ")}${recallPart}; rating ${candidate.rating} vs practice ${r(candidate.practiceEstimate)}`;
    }
    case "new-problem": {
      const topic = candidate.nodeId === null ? "" : `, topic ${candidate.nodeId}`;
      return `new problem at rating ${candidate.rating} (practice estimate ${r(candidate.practiceEstimate)} + 100${topic})`;
    }
  }
}
