import { Request, Response } from 'express';
import { getContractUser } from '../middlewares/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/ApiResponse';
import { describeCriteria, getReviewCriteria, getReviewScope } from '../services/playbook/criteria.service';
import type { ContractTypeCriteriaQuery } from '../validations/criteria.validation';

export const getContractTypeCriteriaHandler = asyncHandler(async (req: Request, res: Response) => {
  const { party, industry } = req.query as ContractTypeCriteriaQuery;
  ok(res, await describeCriteria(req.params.code, party, [], industry ?? null));
});

export const getReviewScopeHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  ok(res, await getReviewScope(user.orgId, req.params.id));
});

export const getReviewCriteriaHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  ok(res, await getReviewCriteria(user.orgId, req.params.reviewId));
});
