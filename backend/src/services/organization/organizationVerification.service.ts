import mongoose from 'mongoose';
import { logger } from '../../config/logger';
import { AppError } from '../../errors/AppError';
import { Organization, OrganizationModel } from '../../models/organization.model';
import { MembershipModel } from '../../models/membership.model';
import { UserModel } from '../../models/user.model';
import type { ReleaseTaxCodeInput, ReviewVerificationInput } from '../../validations/organization.validation';
import { taxCodeDigits } from '../../utils/taxCode';
import { startTrialOnApproval } from '../billing/subscription.service';
import { createFileDownloadLink, deleteContractFile, StoredFile, uploadPrivateFile } from '../contract/storage.service';

type VerificationDocument = NonNullable<NonNullable<Organization['verification']>['document']>;

const storedFile = (document: VerificationDocument): StoredFile => ({
  key: document.key,
  resourceType: document.resourceType,
  deliveryType: document.deliveryType,
  format: document.format ?? undefined,
});

/** The verification state shown to members and Managers; storage keys stay on the server. */
export function verificationView(organization: Pick<Organization, 'verification'>) {
  const verification = organization.verification;
  return {
    status: verification?.status ?? 'unverified',
    fileName: verification?.document?.fileName ?? null,
    submittedAt: verification?.submittedAt ?? null,
    reviewedAt: verification?.reviewedAt ?? null,
    reason: verification?.reason ?? null,
  };
}

/** Removes a business license that is no longer needed. Storage errors never fail the request. */
export async function discardVerificationDocument(organization?: Pick<Organization, 'verification'> | null) {
  const document = organization?.verification?.document;
  if (!document) return;
  try {
    await deleteContractFile(storedFile(document));
  } catch (error) {
    logger.warn('Could not delete a business license file', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** The Owner sends the business license for a Manager to check. A pending one can be replaced. */
export async function submitVerification(
  organizationId: string,
  userId: string,
  file: { buffer: Buffer; originalname: string; mimetype: string },
) {
  const organization = await OrganizationModel.findById(organizationId);
  if (!organization) throw AppError.notFound('Không tìm thấy tổ chức.');
  if (organization.verification?.status === 'verified') throw AppError.conflict('Tổ chức đã được xác thực.');
  if (!organization.taxCode)
    throw AppError.badRequest('Vui lòng cập nhật mã số thuế của tổ chức trước khi gửi xác thực.');

  const stored = await uploadPrivateFile(file.buffer, `organizations/${organizationId}/verification`, file.originalname);
  const verification = {
    status: 'pending' as const,
    document: { ...stored, fileName: file.originalname, mimeType: file.mimetype },
    submittedAt: new Date(),
    submittedBy: userId,
  };
  // The name and tax code the license proves must still be the ones read above.
  const previous = await OrganizationModel.findOneAndUpdate(
    {
      _id: organizationId,
      name: organization.name,
      taxCode: organization.taxCode,
      'verification.status': { $ne: 'verified' },
    },
    { $set: { verification } },
  );
  if (!previous) {
    await discardVerificationDocument({ verification } as unknown as Organization);
    throw AppError.conflict('Thông tin tổ chức vừa thay đổi. Vui lòng tải lại trang rồi gửi lại.');
  }
  await discardVerificationDocument(previous);
  return (await OrganizationModel.findById(organizationId))!;
}

/**
 * A Manager approves or rejects a pending request, or withdraws an approval (reject).
 * The first approval also starts the 7-day trial.
 * `submittedAt` names the submission the Manager looked at: a newer one is never decided unseen.
 */
export async function reviewVerification(organizationId: string, managerId: string, input: ReviewVerificationInput) {
  const organization = await OrganizationModel.findById(organizationId);
  if (!organization) throw AppError.notFound('Không tìm thấy tổ chức.');
  const approve = input.decision === 'approve';
  try {
    return await mongoose.connection.transaction(async (session) => {
      const updated = await OrganizationModel.findOneAndUpdate(
        {
          _id: organizationId,
          name: organization.name,
          taxCode: organization.taxCode,
          'verification.status': approve ? 'pending' : { $in: ['pending', 'verified'] },
          'verification.submittedAt': input.submittedAt,
        },
        {
          $set: {
            'verification.status': approve ? 'verified' : 'rejected',
            'verification.reviewedAt': new Date(),
            'verification.reviewedBy': managerId,
            ...(approve ? { 'verification.taxCode': taxCodeDigits(organization.taxCode) } : { 'verification.reason': input.reason }),
          },
          $unset: approve ? { 'verification.reason': 1 } : { 'verification.taxCode': 1 },
        },
        { new: true, session },
      );
      if (!updated)
        throw AppError.conflict('Yêu cầu xác thực đã thay đổi hoặc đã được xử lý. Vui lòng tải lại trang.');
      if (approve) await startTrialOnApproval(organizationId, session);
      return updated;
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000)
      throw AppError.conflict('Mã số thuế này đã được xác thực cho một tổ chức khác.', 'TAX_CODE_ALREADY_VERIFIED');
    throw error;
  }
}

/**
 * A Manager takes a tax code back from an organization that does not own it, at any
 * verification status, so the real company can register. The Owner cannot register it again.
 */
export async function releaseTaxCode(organizationId: string, managerId: string, input: ReleaseTaxCodeInput) {
  return mongoose.connection.transaction(async (session) => {
    const organization = await OrganizationModel.findOneAndUpdate(
      { _id: organizationId, taxCode: input.taxCode },
      {
        $set: {
          'verification.status': 'rejected',
          'verification.reason': input.reason,
          'verification.reviewedAt': new Date(),
          'verification.reviewedBy': managerId,
        },
        $unset: { taxCode: 1, taxCodeKey: 1, 'verification.taxCode': 1 },
      },
      { new: true, session },
    );
    if (!organization) {
      if (!(await OrganizationModel.exists({ _id: organizationId }).session(session)))
        throw AppError.notFound('Không tìm thấy tổ chức.');
      throw AppError.conflict('Mã số thuế của tổ chức vừa thay đổi. Vui lòng tải lại trang.');
    }
    const owner = await MembershipModel.findOne({ orgId: organizationId, role: 'owner' }).session(session);
    if (owner)
      await UserModel.updateOne(
        { _id: owner.userId },
        { $addToSet: { blockedTaxCodes: taxCodeDigits(input.taxCode) } },
        { session },
      );
    return organization;
  });
}

/** A short-lived link to the submitted business license. */
export async function getVerificationDocument(organizationId: string) {
  const document = (await OrganizationModel.findById(organizationId))?.verification?.document;
  if (!document) throw AppError.notFound('Tổ chức chưa gửi giấy phép kinh doanh.');
  return { ...createFileDownloadLink(storedFile(document)), fileName: document.fileName, mimeType: document.mimeType };
}
