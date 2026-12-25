import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/ApiResponse';
import { getOwnSchedule, saveOwnSchedule } from '../services/review/expertSchedule.service';

export const getOwnScheduleHandler = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, await getOwnSchedule(req.user!.sub));
});

export const saveOwnScheduleHandler = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, await saveOwnSchedule(req.user!.sub, req.body));
});
