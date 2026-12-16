import { Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import { getOrganizationUser } from '../middlewares/auth.middleware';
import {
  createOrganization,
  deleteOrganization,
  getOrganization,
  listOrganizations,
  updateOrganization,
} from '../services/organization/organization.service';
import { asyncHandler } from '../utils/asyncHandler';
import { ok, paginated } from '../utils/ApiResponse';
import { listOrganizationsQuerySchema } from '../validations/organization.validation';
import { vietnamAddressDirectory } from '../services/organization/vietnamAddress';
import { recordAudit, requestActor } from '../services/audit/audit.service';
import { OrganizationModel } from '../models/organization.model';
import {
  getVerificationDocument,
  releaseTaxCode,
  reviewVerification,
  submitVerification,
  verificationView,
} from '../services/organization/organizationVerification.service';

export const organizationAddressOptionsHandler = asyncHandler(async (_req, res) => {
  ok(res, vietnamAddressDirectory);
});

function toOrganizationResponse(organization: Awaited<ReturnType<typeof getOrganization>>) {
  return {
    id: organization.id,
    name: organization.name,
    taxCode: organization.taxCode ?? null,
    address: organization.address ?? null,
    addressDetails: organization.addressDetails ?? null,
    industry: organization.industry ?? null,
    verification: verificationView(organization),
    createdAt: organization.createdAt,
    updatedAt: organization.updatedAt,
  };
}

export const createOrganizationHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();

  const organization = await createOrganization(req.user.sub, req.body);
  ok(res, toOrganizationResponse(organization), 201);
});

export const listOrganizationsHandler = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, search, industry, verification } = listOrganizationsQuerySchema.parse(req.query);
  const { items, total } = await listOrganizations(page, limit, { search, industry, verification });
  paginated(res, items.map(toOrganizationResponse), { page, limit, total });
});

export const getOrganizationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getOrganizationUser(req);
  const organization = await getOrganization(req.params.id, user.orgId);
  ok(res, toOrganizationResponse(organization));
});

export const updateOrganizationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getOrganizationUser(req);
  const organization = await updateOrganization(req.params.id, user.orgId, req.body, user.sub);
  ok(res, toOrganizationResponse(organization));
});

export const submitVerificationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getOrganizationUser(req);
  if (req.params.id !== user.orgId) throw AppError.forbidden();
  if (!req.file) throw AppError.badRequest('Vui lòng chọn tệp giấy phép kinh doanh.');
  const organization = await submitVerification(user.orgId, user.sub, req.file);
  await recordAudit({ action: 'organization.verification_submit', actor: requestActor(req.user), orgId: organization.id, target: { type: 'organization', id: organization.id, label: organization.name }, changes: { taxCode: organization.taxCode } });
  ok(res, toOrganizationResponse(organization));
});

export const reviewVerificationHandler = asyncHandler(async (req: Request, res: Response) => {
  const organization = await reviewVerification(req.params.id, req.user!.sub, req.body);
  const approved = organization.verification?.status === 'verified';
  await recordAudit({
    action: approved ? 'organization.verification_approve' : 'organization.verification_reject',
    actor: requestActor(req.user),
    orgId: organization.id,
    target: { type: 'organization', id: organization.id, label: organization.name },
    changes: { taxCode: organization.taxCode, ...(approved ? {} : { reason: organization.verification?.reason }) },
  });
  ok(res, toOrganizationResponse(organization));
});

export const releaseTaxCodeHandler = asyncHandler(async (req: Request, res: Response) => {
  const organization = await releaseTaxCode(req.params.id, req.user!.sub, req.body);
  await recordAudit({
    action: 'organization.tax_code_release',
    actor: requestActor(req.user),
    orgId: organization.id,
    target: { type: 'organization', id: organization.id, label: organization.name },
    changes: { taxCode: req.body.taxCode, reason: req.body.reason },
  });
  ok(res, toOrganizationResponse(organization));
});

export const verificationDocumentHandler = asyncHandler(async (req: Request, res: Response) => {
  // Managers open any license; an Owner only the one of their organization.
  if (req.user!.role !== 'manager' && req.params.id !== getOrganizationUser(req).orgId) throw AppError.forbidden();
  res.setHeader('Cache-Control', 'private, no-store');
  ok(res, await getVerificationDocument(req.params.id));
});

export const deleteOrganizationHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = getOrganizationUser(req);
  const organization = await OrganizationModel.findById(req.params.id).select('name').lean();
  await deleteOrganization(req.params.id, user.orgId, user.sub);
  await recordAudit({ action: 'organization.delete', actor: requestActor(req.user), orgId: req.params.id, target: { type: 'organization', id: req.params.id, label: organization?.name ?? null } });
  res.status(204).send();
});
