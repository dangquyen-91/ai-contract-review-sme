import { z } from 'zod';
import { CRITERIA_SET_UNIT_KINDS } from '../models/criteriaSetUnit.model';

const revision = z.number().int().nonnegative();

export const criteriaSetUnitIdSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) });

export const criteriaSetUnitListSchema = z.object({
  kind: z.enum(CRITERIA_SET_UNIT_KINDS).optional(),
});

const definition = z.unknown().refine((value) => value !== undefined, 'Thiếu nội dung bản nháp.');

export const createCriteriaSetUnitSchema = z
  .object({
    kind: z.enum(['clause', 'contract']),
    definition,
  })
  .strict();

export const saveCriteriaSetUnitSchema = z.object({ revision, definition }).strict();

export const criteriaSetUnitRevisionSchema = z.object({ revision }).strict();

const objectId = z.string().regex(/^[a-f\d]{24}$/i);

export const criteriaSetReleaseIdSchema = z.object({ id: objectId });

export const publishCriteriaSetSchema = z
  .object({
    baseReleaseId: objectId,
    unitRevisions: z.array(z.object({ unitId: objectId, revision }).strict()).min(1).max(500),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export type CreateCriteriaSetUnitInput = z.infer<typeof createCriteriaSetUnitSchema>;

export const createTestRunSchema = z
  .object({
    contractType: z.string().trim().regex(/^[a-z][a-z0-9_]{0,63}$/),
    ourParty: z.string().trim().regex(/^[a-z][a-z0-9_]{0,63}$/).optional(),
    industry: z.string().trim().regex(/^[a-z][a-z0-9_]{0,63}$/).optional(),
    sourceRunId: objectId.optional(),
  })
  .strict();

export const testRunIdSchema = z.object({ id: objectId });
