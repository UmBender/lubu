import { z } from "zod";

// Competitive Companion payload schema, URL mapping and sample writer (ADR-T18-1).

export const CompanionTestSchema = z.object({
  input: z.string(),
  output: z.string(),
});

export const CompanionBatchSchema = z.object({
  id: z.string().min(1),
  size: z.number().int().min(1),
});

export const CompanionPayloadSchema = z.object({
  name: z.string().min(1),
  group: z.string().default(""),
  url: z.string().url(),
  tests: z.array(CompanionTestSchema),
  batch: CompanionBatchSchema.optional(),
});

export type CompanionPayload = z.infer<typeof CompanionPayloadSchema>;

export interface CompanionTarget {
  /** Unit folder relative to ~/comp (e.g. `contest/cf/2293`, `questions/foo`). */
  unit: string;
  /** Problem subfolder name inside `samples/` (e.g. `a`, `c1`, `INCMEX`, `main`). */
  problem: string;
}

export interface CompanionSaved {
  unit: string;
  problem: string;
  sampleCount: number;
  writeupCreated: boolean;
  batch?: { id: string; size: number };
}

export type CompanionResult =
  | { ok: true; status: 200; saved: CompanionSaved }
  | { ok: false; status: 400; error: string };

export function targetForCompanion(_url: string, _name: string): CompanionTarget {
  throw new Error("todo");
}

export function writeCompanionProblem(_repo: string, _payload: CompanionPayload): CompanionSaved {
  throw new Error("todo");
}

export function handleCompanionRequest(_repo: string, _body: string): CompanionResult {
  throw new Error("todo");
}
