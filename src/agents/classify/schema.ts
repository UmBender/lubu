import { z } from "zod";

// The answer of the classify prompt (ADR-T08-1). The shape is checked here;
// the rules of the taxonomy are checked by validate.ts.

export const Label = z.object({ node: z.string(), confidence: z.number() });
export type Label = z.infer<typeof Label>;

export const DimensionLabels = z.object({
  primary: z.array(Label),
  secondary: z.array(Label),
});
export type DimensionLabels = z.infer<typeof DimensionLabels>;

export const Labelling = z.object({ subject: DimensionLabels, idea: DimensionLabels });
export type Labelling = z.infer<typeof Labelling>;

export const ClassifyItem = Labelling.extend({ problem: z.string() });
export type ClassifyItem = z.infer<typeof ClassifyItem>;

/** One answer per batch: one result per problem of the prompt. */
export const ClassifyAnswer = z.object({ results: z.array(ClassifyItem) });
export type ClassifyAnswer = z.infer<typeof ClassifyAnswer>;
