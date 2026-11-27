import type { Kysely } from "kysely";
import type { Clock } from "../core/clock.ts";
import type { Database } from "../store/schema.ts";
import type { Taxonomy } from "../taxonomy/types.ts";
import type { LogFit } from "./difficulty.ts";
import type { Suggestion } from "./recommend.ts";

// `lubu skills` (T09): reads the database, estimates every node and saves a
// snapshot in skill_estimate (ADR-T09-1).

export interface SkillOptions {
  db: Kysely<Database>;
  taxonomy: Taxonomy;
  clock: Clock;
  dryRun?: boolean;
}

export interface NodeSkill {
  nodeId: string;
  value: number;
  uncertainty: number;
  evidence: number;
  lastEvidenceAt: string | null;
  suggestions: Suggestion[];
}

export interface SiteCount {
  site: string;
  rated: number;
  unrated: number;
}

export interface CsesSection {
  category: string;
  tasks: number;
  median: number;
  shift: number;
}

export interface SkillReport {
  modelVersion: number;
  computedAt: string;
  global: { value: number; uncertainty: number; evidence: number };
  /** Nodes with evidence, in taxonomy order. */
  nodes: NodeSkill[];
  sites: SiteCount[];
  csesFit: LogFit | null;
  csesSections: CsesSection[];
  /** Snapshot rows written (0 on a dry run). */
  saved: number;
}

export function computeSkills(_options: SkillOptions): Promise<SkillReport> {
  throw new Error("todo");
}
