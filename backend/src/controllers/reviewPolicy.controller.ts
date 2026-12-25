import { Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import { getOrganizationUser } from '../middlewares/auth.middleware';
import { recordActivity } from '../services/audit/activity.service';
import {
  getReviewPolicy,
  getReviewPolicyOptions,
  listReviewPolicyHistory,
  REVIEW_POLICY_AUDIT_ACTION,
  saveReviewPolicy,
} from '../services/playbook/companyPolicy.service';
import { asyncHandler } from '../utils/asyncHandler';
import { ok, paginated } from '../utils/ApiResponse';
import type {
  ReviewPolicyHistoryQuery,
  ReviewPolicyOptionsQuery,
  SaveReviewPolicyInput,
} from '../validations/reviewPolicy.validation';

function ownOrganization(req: Request) {
  const user = getOrganizationUser(req);
  if (req.params.id !== user.orgId) throw AppError.forbidden('Bạn chỉ xem được chính sách của tổ chức mình.');
  return user;
}

export const getReviewPolicyHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = ownOrganization(req);
  ok(res, await getReviewPolicy(user.orgId));
});

export const getReviewPolicyOptionsHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = ownOrganization(req);
  const { contractType } = req.query as ReviewPolicyOptionsQuery;
  ok(res, await getReviewPolicyOptions(user.orgId, contractType));
});

export const saveReviewPolicyHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = ownOrganization(req);
  const input = req.body as SaveReviewPolicyInput;
  const { policy, changes } = await saveReviewPolicy(user.orgId, user.sub, input);
  if (changes) {
    await recordActivity(req.user, REVIEW_POLICY_AUDIT_ACTION, { type: 'organization', id: user.orgId }, {
      revision: policy.revision,
      rules: policy.rules.length,
      ...changes,
    });
  }
  ok(res, policy);
});

export const getReviewPolicyHistoryHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = ownOrganization(req);
  const { page, limit } = req.query as unknown as ReviewPolicyHistoryQuery;
  const { items, total } = await listReviewPolicyHistory(user.orgId, page, limit);
  paginated(res, items, { page, limit, total });
});
