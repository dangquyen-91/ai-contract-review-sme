import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/ApiResponse';
import { getContractUser } from '../middlewares/auth.middleware';
import * as verificationService from '../services/review/verification.service';
import { AddFindingInput, DecideFindingInput } from '../validations/verification.validation';
import { ExpertWorkQuery } from '../validations/verification.validation';
import { listExpertWork } from '../services/review/expertWork.service';
import { notifyExpertChat } from '../services/review/expertChatRealtime.service';
import { hasExpertSupport } from '../services/billing/subscription.service';
import { contractTitle, recordActivity } from '../services/audit/activity.service';

export const listExpertWorkHandler = asyncHandler(async (req: Request, res: Response) => {
  ok(res, await listExpertWork(req.user!.sub, req.query as unknown as ExpertWorkQuery));
});

export const getVerificationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  const result = await verificationService.getVerification(user.orgId, req.params.reviewId);
  // Lets the page offer an upgrade instead of a request the plan does not include.
  ok(res, { ...result, expertSupport: await hasExpertSupport(user.orgId) });
});

export const requestVerificationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  const verification = await verificationService.requestVerification(user.orgId, user.sub, req.params.reviewId, req.body.note, req.body.shareOriginalFile);
  await recordActivity(req.user, 'verification.request', { type: 'contract', id: String(verification.contractId), label: await contractTitle(verification.contractId) });
  ok(res, verification, 201);
});

export const getExpertOriginalFileHandler = asyncHandler(async (req: Request, res: Response) => {
  const file = await verificationService.getExpertOriginalFile(req.user!.sub, req.params.reviewId, Number(req.query.attempt));
  const supported = ['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  const mimeType = supported.find((type) => type === file.mimeType) ?? 'application/octet-stream';
  const name = encodeURIComponent((file.fileName ?? 'contract').replace(/['()]/g, '_'));
  res.set({
    'Content-Type': mimeType,
    'Content-Disposition': `attachment; filename="contract"; filename*=UTF-8''${name}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  }).send(file.buffer);
});

export const getExpertFullTextHandler = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, await verificationService.getExpertFullText(req.user!.sub, req.params.reviewId, Number(req.query.attempt)));
});

export const shareVerificationOriginalHandler = asyncHandler(async (req: Request, res: Response) => {
  const actor = getContractUser(req);
  await verificationService.shareVerificationOriginal(actor.orgId, actor.sub, req.params.reviewId, req.body.attempt);
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, null);
});

export const getExpertWorkspaceHandler = asyncHandler(async (req: Request, res: Response) => {
  ok(res, await verificationService.getExpertWorkspace(req.user!.sub, req.params.reviewId, req.query.attempt === undefined ? undefined : Number(req.query.attempt)));
});

export const startVerificationHandler = asyncHandler(async (req: Request, res: Response) => {
  const verification = await verificationService.startVerification(req.user!.sub, req.params.reviewId);
  notifyExpertChat(req.params.reviewId);
  ok(res, verification);
});

export const decideFindingHandler = asyncHandler(async (req: Request, res: Response) => {
  ok(
    res,
    await verificationService.decideFinding(
      req.user!.sub,
      req.params.reviewId,
      req.params.findingId,
      req.body as DecideFindingInput,
    ),
  );
});

export const addFindingHandler = asyncHandler(async (req: Request, res: Response) => {
  ok(res, await verificationService.addFinding(req.user!.sub, req.params.reviewId, req.body as AddFindingInput), 201);
});

export const removeFindingHandler = asyncHandler(async (req: Request, res: Response) => {
  await verificationService.removeFinding(req.user!.sub, req.params.reviewId, req.params.findingId);
  res.status(204).send();
});

export const approveVerificationHandler = asyncHandler(async (req: Request, res: Response) => {
  const verification = await verificationService.approveVerification(req.user!.sub, req.params.reviewId, req.body?.decisionNote);
  notifyExpertChat(req.params.reviewId);
  ok(res, verification);
});

export const returnVerificationHandler = asyncHandler(async (req: Request, res: Response) => {
  const verification = await verificationService.returnVerification(req.user!.sub, req.params.reviewId, req.body.reason);
  notifyExpertChat(req.params.reviewId);
  ok(res, verification);
});

export const listVerificationQueueHandler = asyncHandler(async (req: Request, res: Response) => {
  const status = req.query.status as 'requested' | 'in_progress' | 'all' | undefined;
  ok(res, await verificationService.listVerificationQueue(req.user!.sub, status));
});
