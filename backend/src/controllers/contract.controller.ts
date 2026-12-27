import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../errors/AppError';
import { ok, paginated } from '../utils/ApiResponse';
import { parsePagination } from '../utils/pagination';
import { getContractUser } from '../middlewares/auth.middleware';
import * as contractService from '../services/contract/contract.service';
import { assertAccountReviewPolicy } from '../services/contract/personalReviewPolicy';
import { confirmContractProfile } from '../services/contract/contractClassification.service';
import { retryClassification } from '../services/contract/classificationWorker.service';
import { ListContractsQuery } from '../validations/contract.validation';
import { contractReviewQuote } from '../services/billing/contractReviewPurchase.service';
import { findVersionMatch } from '../services/contract/versionMatch.service';
import { attachAsVersion, detachVersion } from '../services/contract/versionTransfer.service';
import { compareContractVersions } from '../services/contract/versionCompare.service';
import { contractTitle, recordActivity } from '../services/audit/activity.service';

export const contractReviewQuoteHandler = asyncHandler(async (req, res) => {
  const user = getContractUser(req);
  ok(res, await contractReviewQuote(user.sub, user.orgId, req.params.id));
});

export const createContractHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  const respondAsync = /\brespond-async\b/i.test(req.get('Prefer') ?? '');
  if (req.body.type) assertAccountReviewPolicy(user.role === 'user', req.body.type, req.body.ourParty);

  const contract = await contractService.createContract({
    orgId: user.orgId,
    uploadedBy: user.sub,
    input: req.body,
    file: req.file
      ? { name: req.file.originalname, mimeType: req.file.mimetype, buffer: req.file.buffer }
      : undefined,
    waitForExtraction: !respondAsync,
  });

  await recordActivity(req.user, 'contract.upload', { type: 'contract', id: String(contract._id), label: contract.title });
  if (respondAsync) res.set('Preference-Applied', 'respond-async');
  ok(res, contract, respondAsync ? 202 : 201);
});

export const createContractVersionHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  if (!req.file) throw AppError.badRequest('Vui lòng chọn tệp hợp đồng cho phiên bản mới.');
  const respondAsync = /\brespond-async\b/i.test(req.get('Prefer') ?? '');
  const contract = await contractService.addContractVersion({
    orgId: user.orgId,
    uploadedBy: user.sub,
    contractId: req.params.id,
    note: req.body.note,
    file: { name: req.file.originalname, mimeType: req.file.mimetype, buffer: req.file.buffer },
    waitForExtraction: !respondAsync,
  });
  await recordActivity(req.user, 'contract.version_upload', { type: 'contract', id: req.params.id, label: contract.title });
  if (respondAsync) res.set('Preference-Applied', 'respond-async');
  ok(res, contract, respondAsync ? 202 : 201);
});

export const compareContractVersionsHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  const query = req.query as { from?: string; to?: string };
  ok(res, await compareContractVersions(user.orgId, req.params.id, { from: query.from, to: query.to }));
});

export const listContractVersionsHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  ok(res, await contractService.listContractVersions(user.orgId, req.params.id));
});

export const getVersionMatchHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  ok(res, await findVersionMatch(user.orgId, req.params.id));
});

export const attachVersionHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  ok(
    res,
    await attachAsVersion({
      orgId: user.orgId,
      targetContractId: req.params.id,
      sourceContractId: req.body.sourceContractId,
      note: req.body.note,
    }),
  );
});

export const detachVersionHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  ok(res, await detachVersion({ orgId: user.orgId, contractId: req.params.id, versionId: req.params.versionId }), 201);
});

export const listContractsHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);

  const pagination = parsePagination(req);
  const query = req.query as unknown as ListContractsQuery;
  const [{ items, total }, stats] = await Promise.all([
    contractService.listContracts(user.orgId, query, pagination),
    contractService.getContractListStats(user.orgId),
  ]);

  paginated(res, items, { page: pagination.page, limit: pagination.limit, total, stats });
});

export const getContractHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  const contract = await contractService.getContractById(user.orgId, req.params.id);
  ok(res, contract);
});

export const confirmContractProfileHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  await confirmContractProfile(user.orgId, req.params.id, req.body, user.role === 'user');
  ok(res, await contractService.getContractById(user.orgId, req.params.id));
});

export const retryClassificationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  await retryClassification(user.orgId, req.params.id);
  ok(res, await contractService.getContractById(user.orgId, req.params.id), 202);
});

export const deleteContractHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  const title = await contractTitle(req.params.id);
  await contractService.deleteContract(user.orgId, req.params.id);
  await recordActivity(req.user, 'contract.delete', { type: 'contract', id: req.params.id, label: title });
  res.status(204).send();
});

export const getContractTextHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  const text = await contractService.getContractText(
    user.orgId,
    req.params.id,
    req.query.redacted === 'true',
    req.query.redactionMode === 'partial' ? 'partial' : 'token',
    req.query.versionId as string | undefined,
  );
  ok(res, text);
});

export const getContractFileHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  if (req.query.redacted === 'true') {
    const file = await contractService.getRedactedContractDocx(
      user.orgId,
      req.params.id,
      req.query.versionId as string | undefined,
    );
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `inline; filename="contract-redacted.docx"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'Cache-Control': 'private, no-store',
      'X-LawScan-Redacted': 'partial',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(file.buffer);
    return;
  }
  const link = await contractService.getContractFileLink(
    user.orgId,
    req.params.id,
    req.query.versionId as string | undefined,
  );
  ok(res, link);
});
