import { z } from 'zod';
import { PLAYBOOK_UNIT_KINDS } from '../models/playbookUnit.model';

const revision = z.number().int().nonnegative();

export const playbookUnitIdSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) });

export const playbookUnitListSchema = z.object({
  kind: z.enum(PLAYBOOK_UNIT_KINDS).optional(),
});

const definition = z.unknown().refine((value) => value !== undefined, 'Thiếu nội dung bản nháp.');

export const createPlaybookUnitSchema = z
  .object({
    kind: z.enum(['clause', 'contract']),
    definition,
  })
  .strict();

export const savePlaybookUnitSchema = z.object({ revision, definition }).strict();

export const playbookUnitRevisionSchema = z.object({ revision }).strict();

const objectId = z.string().regex(/^[a-f\d]{24}$/i);

export const playbookReleaseIdSchema = z.object({ id: objectId });

export const publishPlaybookSchema = z
  .object({
    baseReleaseId: objectId,
    unitRevisions: z.array(z.object({ unitId: objectId, revision }).strict()).min(1).max(500),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export type CreatePlaybookUnitInput = z.infer<typeof createPlaybookUnitSchema>;

export const createTestRunSchema = z
  .object({
    contractType: z.string().trim().regex(/^[a-z][a-z0-9_]{0,63}$/),
    ourParty: z.string().trim().regex(/^[a-z][a-z0-9_]{0,63}$/).optional(),
    industry: z.string().trim().regex(/^[a-z][a-z0-9_]{0,63}$/).optional(),
    sourceRunId: objectId.optional(),
  })
  .strict();

export const testRunIdSchema = z.object({ id: objectId });
