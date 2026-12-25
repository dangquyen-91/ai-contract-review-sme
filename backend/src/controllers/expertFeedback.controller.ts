import { asyncHandler } from '../utils/asyncHandler';
import { ok, paginated } from '../utils/ApiResponse';
import * as feedback from '../services/review/expertFeedback.service';
import {
  FeedbackPeriod,
  ManagedFeedbackQuery,
  OwnFeedbackQuery,
} from '../validations/expertFeedback.validation';

export const getExpertFeedbackHandler = asyncHandler(async (req, res) => {
  const { attempt } = req.query as unknown as { attempt?: number };
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, await feedback.getExpertFeedback(req.user!, req.params.reviewId, attempt));
});

export const saveExpertFeedbackHandler = asyncHandler(async (req, res) => {
  const { created, ...result } = await feedback.saveExpertFeedback(
    req.user!,
    req.params.reviewId,
    req.body,
  );
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, result, created ? 201 : 200);
});

export const listOwnFeedbackHandler = asyncHandler(async (req, res) => {
  const query = req.query as unknown as OwnFeedbackQuery;
  const { items, total, summary } = await feedback.listOwnFeedback(req.user!.sub, query);
  res.setHeader('Cache-Control', 'private, no-store');
  paginated(res, items, { page: query.page, limit: query.limit, total, summary });
});

export const listExpertRatingsHandler = asyncHandler(async (req, res) => {
  const { period } = req.query as unknown as { period: FeedbackPeriod };
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, await feedback.listExpertRatings(period));
});

export const listManagedFeedbackHandler = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ManagedFeedbackQuery;
  const { items, total } = await feedback.listManagedFeedback(query);
  res.setHeader('Cache-Control', 'private, no-store');
  paginated(res, items, { page: query.page, limit: query.limit, total });
});
