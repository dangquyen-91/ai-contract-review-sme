import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/ApiResponse';
import { listExpertMessages, sendExpertMessage } from '../services/review/expertChat.service';
import { issueChatTicket, notifyExpertChat } from '../services/review/expertChatRealtime.service';
import * as meetings from '../services/review/expertMeeting.service';
import { ExpertChatQuery } from '../validations/expertChat.validation';

export const listExpertMessagesHandler = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  ok(
    res,
    await listExpertMessages(
      req.user!,
      req.params.reviewId,
      req.query as unknown as ExpertChatQuery,
    ),
  );
});

export const sendExpertMessageHandler = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await sendExpertMessage(req.user!, req.params.reviewId, req.body);
  if (!result.replayed) notifyExpertChat(req.params.reviewId);
  ok(res, result, result.replayed ? 200 : 201);
});

export const getExpertMeetingHandler = asyncHandler(async (req, res) => {
  const { attempt } = req.query as unknown as { attempt?: number };
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, await meetings.getExpertMeeting(req.user!, req.params.reviewId, attempt));
});

export const listFreeSlotsHandler = asyncHandler(async (req, res) => {
  const { attempt } = req.query as unknown as { attempt?: number };
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, await meetings.listFreeSlots(req.user!, req.params.reviewId, attempt));
});

export const bookExpertMeetingHandler = asyncHandler(async (req, res) => {
  const result = await meetings.bookExpertMeeting(req.user!, req.params.reviewId, req.body);
  notifyExpertChat(req.params.reviewId);
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, result, 201);
});

export const updateExpertMeetingHandler = asyncHandler(async (req, res) => {
  const result = await meetings.updateExpertMeeting(req.user!, req.params.reviewId, req.body);
  notifyExpertChat(req.params.reviewId);
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, result);
});

export const issueChatTicketHandler = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  ok(res, await issueChatTicket(req.user!, req.params.reviewId, req.body.attempt), 201);
});
