import { z } from "zod";

// Shape of data/taxonomy.yaml as written by hand (ADR-T03-1). Integrity
// rules that cross nodes (unique ids, references, depth) live in validate.ts.

const nodeFields = {
  id: z.string(),
  name: z.string().trim().min(1),
  description: z.string().trim().min(1).max(200),
  deprecated: z.boolean().optional(),
  replaced_by: z.string().optional(),
};

/** A subject node; its level is its depth in `children` (1 area … 4 variation). */
export interface RawSubject {
  id: string;
  name: string;
  description: string;
  deprecated?: boolean | undefined;
  replaced_by?: string | undefined;
  children?: RawSubject[] | undefined;
}

export const RawSubjectSchema: z.ZodType<RawSubject> = z.lazy(() =>
  z.strictObject({ ...nodeFields, children: z.array(RawSubjectSchema).optional() }),
);

export const RawFlatNodeSchema = z.strictObject(nodeFields);
export type RawFlatNode = z.infer<typeof RawFlatNodeSchema>;

const MappingSchema = z.record(z.string(), z.array(z.string()));

export const RawTaxonomySchema = z.strictObject({
  version: z.number().int().min(1),
  subjects: z.array(RawSubjectSchema),
  ideas: z.array(RawFlatNodeSchema),
  pitfalls: z.array(RawFlatNodeSchema),
  mappings: z.strictObject({
    codeforces: MappingSchema,
    cses: MappingSchema,
    atcoder: MappingSchema,
  }),
});
export type RawTaxonomy = z.infer<typeof RawTaxonomySchema>;
