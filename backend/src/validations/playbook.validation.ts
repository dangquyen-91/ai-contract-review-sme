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

export type CreatePlaybookUnitInput = z.infer<typeof createPlaybookUnitSchema>;
