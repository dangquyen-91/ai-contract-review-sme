import { z } from 'zod';

const code = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{0,63}$/, 'Mã không hợp lệ.');

export const contractTypeCriteriaParamSchema = z.object({ code });

export const contractTypeCriteriaQuerySchema = z.object({ party: code.optional(), industry: code.optional() }).strict();

export type ContractTypeCriteriaQuery = z.infer<typeof contractTypeCriteriaQuerySchema>;
