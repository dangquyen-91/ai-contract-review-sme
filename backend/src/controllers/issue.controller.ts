import { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../errors/AppError';
import { ok } from '../utils/ApiResponse';
import { getContractUser } from '../middlewares/auth.middleware';
import { recordActivity } from '../services/audit/activity.service';
import {
  DECISION_LABELS,
  clearIssueDecision,
  decideApproval,
  decideIssue,
  getContractIssues,
  submitApproval,
} from '../services/contract/issueDecision.service';
import {
  exportNegotiationDocx,
  getNegotiation,
  updateProposal,
} from '../services/contract/negotiation.service';
import type { IssueDecision } from '../models/contract.model';

type IssueSource = 'playbook' | 'document' | 'company';

function actorOf(req: Request) {
  const user = getContractUser(req);
  return { userId: user.sub, role: user.role, orgId: user.orgId };
}

export const getContractIssuesHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  ok(res, await getContractIssues(user.orgId, req.params.id));
});

export const decideIssueHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as { source: IssueSource; decision: IssueDecision; note?: string };
  const { result, title, issue } = await decideIssue(
    actorOf(req),
    req.params.id,
    req.params.code,
    body,
  );
  await recordActivity(
    req.user,
    'contract.issue_decide',
    { type: 'contract', id: req.params.id, label: title },
    { criterion: issue.code, title: issue.title, decision: DECISION_LABELS[body.decision] },
  );
  ok(res, result);
});

export const clearIssueDecisionHandler = asyncHandler(async (req: Request, res: Response) => {
  const source = (req.query as { source: IssueSource }).source;
  const { result, title } = await clearIssueDecision(
    actorOf(req),
    req.params.id,
    req.params.code,
    source,
  );
  await recordActivity(
    req.user,
    'contract.issue_clear',
    { type: 'contract', id: req.params.id, label: title },
    { criterion: req.params.code },
  );
  ok(res, result);
});

export const approvalActionHandler = asyncHandler(async (req: Request, res: Response) => {
  const actor = actorOf(req);
  const action = req.params.action as 'submit' | 'approve' | 'reject';
  const note = (req.body as { note?: string } | undefined)?.note;
  if (action !== 'submit' && actor.role !== 'owner') {
    throw AppError.forbidden(
      'Chỉ chủ tổ chức mới được duyệt hoặc từ chối hợp đồng.',
      'APPROVAL_OWNER_ONLY',
    );
  }
  const { result, title } =
    action === 'submit'
      ? await submitApproval(actor, req.params.id)
      : await decideApproval(
          actor,
          req.params.id,
          action === 'approve' ? 'approved' : 'rejected',
          note,
        );
  const auditAction =
    action === 'submit'
      ? 'contract.approval_submit'
      : action === 'approve'
        ? 'contract.approval_approve'
        : 'contract.approval_reject';
  await recordActivity(
    req.user,
    auditAction,
    { type: 'contract', id: req.params.id, label: title },
    { versionNumber: result.versionNumber, ...(note ? { note } : {}) },
  );
  ok(res, result);
});

export const getNegotiationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  ok(res, await getNegotiation(user.orgId, req.params.id));
});

export const updateProposalHandler = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as {
    source: IssueSource;
    revisedText?: string | null;
    reason?: string | null;
  };
  const { result, title, issue } = await updateProposal(
    actorOf(req),
    req.params.id,
    req.params.code,
    body,
  );
  await recordActivity(
    req.user,
    'contract.proposal_edit',
    { type: 'contract', id: req.params.id, label: title },
    { criterion: issue.code, title: issue.title },
  );
  ok(res, result);
});

export const exportNegotiationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getContractUser(req);
  const file = await exportNegotiationDocx(user.orgId, req.params.id);
  await recordActivity(
    req.user,
    'contract.negotiation_export',
    { type: 'contract', id: req.params.id, label: file.title },
    { versionNumber: file.versionNumber, items: file.count },
  );
  res
    .type('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    .setHeader(
      'Content-Disposition',
      `attachment; filename="de-nghi-sua-doi-v${file.versionNumber}.docx"`,
    )
    .setHeader('Cache-Control', 'no-store')
    .send(file.buffer);
});
