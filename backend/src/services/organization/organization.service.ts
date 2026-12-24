import { AppError } from '../../errors/AppError';
import mongoose from 'mongoose';
import { OrganizationInvitationModel } from '../../models/organizationInvitation.model';
import { ContractModel } from '../../models/contract.model';
import { OrganizationModel } from '../../models/organization.model';
import { UserModel } from '../../models/user.model';
import { MembershipModel } from '../../models/membership.model';
import { countMembers } from '../identity/account.service';
import {
  CreateOrganizationInput,
  UpdateOrganizationInput,
} from '../../validations/organization.validation';
import { searchPattern } from '../../utils/regex';
import { taxCodeDigits } from '../../utils/taxCode';
import { organizationNameKey, organizationNamePattern } from '../../utils/organizationName';
import { discardVerificationDocument } from './organizationVerification.service';

function ensureOrganizationAccess(organizationId: string, userOrganizationId: string) {
  if (organizationId !== userOrganizationId) throw AppError.forbidden();
}

const taxCodeTaken = () =>
  AppError.conflict(
    'Mã số thuế này đã được đăng ký cho một tổ chức khác. Nếu đây là doanh nghiệp của bạn, hãy nhờ Chủ tổ chức mời bạn tham gia hoặc liên hệ LawScan.',
    'TAX_CODE_TAKEN',
  );
const isTaxCodeConflict = (error: unknown) =>
  (error as { code?: number }).code === 11000 &&
  Boolean((error as { keyPattern?: Record<string, number> }).keyPattern?.taxCodeKey);

const nameTaken = () =>
  AppError.conflict(
    'Tên tổ chức này đã được sử dụng. Vui lòng chọn tên khác hoặc nhờ Chủ tổ chức mời bạn tham gia.',
    'ORGANIZATION_NAME_TAKEN',
  );
const isNameConflict = (error: unknown) =>
  (error as { code?: number }).code === 11000 &&
  Boolean((error as { keyPattern?: Record<string, number> }).keyPattern?.nameKey);
const uniqueConflict = (error: unknown) =>
  isTaxCodeConflict(error) ? taxCodeTaken() : isNameConflict(error) ? nameTaken() : undefined;

/** Refuses a name another organization uses, ignoring case and spacing. The unique `nameKey` also stops simultaneous requests. */
async function assertNameFree(name: string, organizationId?: string, session: mongoose.ClientSession | null = null) {
  const taken = await OrganizationModel.exists({
    ...(organizationId ? { _id: { $ne: organizationId } } : {}),
    $or: [{ nameKey: organizationNameKey(name) }, { name: organizationNamePattern(name) }],
  }).session(session);
  if (taken) throw nameTaken();
}

/** Refuses a tax code another organization uses. The unique `taxCodeKey` also stops simultaneous requests. */
async function assertTaxCodeFree(
  taxCode: string,
  ownerId: string,
  organizationId?: string,
  session: mongoose.ClientSession | null = null,
) {
  const digits = taxCodeDigits(taxCode);
  if (await UserModel.exists({ _id: ownerId, blockedTaxCodes: digits }).session(session))
    throw AppError.forbidden(
      'LawScan đã thu hồi mã số thuế này khỏi tài khoản của bạn. Vui lòng liên hệ LawScan nếu có nhầm lẫn.',
      'TAX_CODE_BLOCKED',
    );
  const written = digits.length > 10 ? [digits, `${digits.slice(0, 10)}-${digits.slice(10)}`] : [digits];
  const taken = await OrganizationModel.exists({
    ...(organizationId ? { _id: { $ne: organizationId } } : {}),
    $or: [{ taxCodeKey: digits }, { taxCode: { $in: written } }],
  }).session(session);
  if (taken) throw taxCodeTaken();
}

export async function createOrganization(userId: string, input: CreateOrganizationInput) {
  try {
    return await mongoose.connection.transaction(async (session) => {
      const user = await UserModel.findOne({ _id: userId, isActive: true, platformRole: null }).session(session);
      if (!user) throw AppError.notFound('Không tìm thấy tài khoản.');
      if (await MembershipModel.exists({ userId }).session(session)) {
        throw AppError.conflict('Tài khoản đã thuộc một tổ chức.');
      }
      // The account type is chosen at sign-up: a personal account stays personal.
      if (user.hasCompletedOnboarding && user.accountType !== 'organization') {
        throw AppError.forbidden('Tài khoản cá nhân không thể tạo tổ chức. Vui lòng đăng ký tài khoản tổ chức.');
      }
      await assertNameFree(input.name, undefined, session);
      if (input.taxCode) await assertTaxCodeFree(input.taxCode, userId, undefined, session);
      user.hasCompletedOnboarding = true;
      user.accountType = 'organization';
      user.permissionsVersion = (user.permissionsVersion ?? 0) + 1;
      await user.save({ session });
      const [organization] = await OrganizationModel.create(
        [
          {
            ...input,
            nameKey: organizationNameKey(input.name),
            ...(input.taxCode ? { taxCodeKey: taxCodeDigits(input.taxCode) } : {}),
          },
        ],
        { session },
      );
      await MembershipModel.create([{ userId, orgId: organization._id, role: 'owner' }], { session });
      // The trial starts when a Manager approves the business license.
      return organization;
    });
  } catch (error) {
    const conflict = uniqueConflict(error);
    if (conflict) throw conflict;
    if ((error as { code?: number }).code === 11000) {
      throw AppError.conflict('Tài khoản đã thuộc một tổ chức.');
    }
    throw error;
  }
}

export async function listOrganizations(page: number, limit: number, filters: { search?: string; industry?: string; verification?: string } = {}) {
  const query: mongoose.FilterQuery<InstanceType<typeof OrganizationModel>> = {};
  if (filters.search) {
    const search = searchPattern(filters.search);
    query.$or = [{ name: search }, { taxCode: search }];
  }
  if (filters.industry) query.industry = filters.industry;
  // Organizations that never sent a license have no verification record.
  if (filters.verification)
    query['verification.status'] = filters.verification === 'unverified' ? { $in: ['unverified', null] } : filters.verification;
  const [items, total] = await Promise.all([
    OrganizationModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    OrganizationModel.countDocuments(query),
  ]);
  return { items, total };
}

export async function getOrganization(organizationId: string, userOrganizationId: string) {
  ensureOrganizationAccess(organizationId, userOrganizationId);
  const organization = await OrganizationModel.findById(organizationId);
  if (!organization) throw AppError.notFound('Không tìm thấy tổ chức.');
  return organization;
}

export async function updateOrganization(
  organizationId: string,
  userOrganizationId: string,
  input: UpdateOrganizationInput,
  // The Owner making the change.
  userId: string,
) {
  ensureOrganizationAccess(organizationId, userOrganizationId);

  const current = await OrganizationModel.findById(organizationId);
  if (!current) throw AppError.notFound('Không tìm thấy tổ chức.');
  // The license proves the name and tax code, so changing either asks for a new check.
  const taxCodeChanged = input.taxCode !== undefined && taxCodeDigits(input.taxCode) !== taxCodeDigits(current.taxCode);
  const nameChanged = input.name !== undefined && input.name !== current.name;
  const identityChanged = taxCodeChanged || nameChanged;
  if (nameChanged) await assertNameFree(input.name!, organizationId);
  if (taxCodeChanged) await assertTaxCodeFree(input.taxCode!, userId, organizationId);
  const organization = await OrganizationModel.findByIdAndUpdate(
    organizationId,
    {
      $set: {
        ...input,
        ...(nameChanged ? { nameKey: organizationNameKey(input.name!) } : {}),
        ...(taxCodeChanged ? { taxCodeKey: taxCodeDigits(input.taxCode) } : {}),
      },
      ...(identityChanged ? { $unset: { verification: 1 } } : {}),
    },
    { new: true, runValidators: true },
  ).catch((error: unknown) => {
    throw uniqueConflict(error) ?? error;
  });
  if (!organization) throw AppError.notFound('Không tìm thấy tổ chức.');
  if (identityChanged) await discardVerificationDocument(current);
  return organization;
}

export async function deleteOrganization(
  organizationId: string,
  userOrganizationId: string,
  userId: string,
) {
  ensureOrganizationAccess(organizationId, userOrganizationId);

  const deleted = await mongoose.connection.transaction(async (session) => {
    // Lock the organization before counting members; invitation acceptance writes it too.
    const organization = await OrganizationModel.findOneAndUpdate(
      { _id: organizationId },
      { $inc: { __v: 1 } },
      { session, new: true },
    );
    if (!organization) throw AppError.notFound('Không tìm thấy tổ chức.');
    const hasContracts = await ContractModel.exists({ orgId: organizationId }).session(session);
    const memberCount = await countMembers(organizationId, session);
    if (hasContracts) throw AppError.conflict('Tổ chức vẫn còn hợp đồng. Vui lòng xóa hợp đồng trước.');
    if (memberCount > 1) throw AppError.conflict('Tổ chức vẫn còn thành viên khác. Vui lòng xóa thành viên trước.');
    const detached = await MembershipModel.deleteOne(
      { userId, orgId: organizationId, role: 'owner' },
      { session },
    );
    if (!detached.deletedCount) throw AppError.forbidden();
    await UserModel.updateOne(
      { _id: userId },
      { $set: { hasCompletedOnboarding: true }, $inc: { permissionsVersion: 1 } },
      { session },
    );
    await OrganizationInvitationModel.updateMany(
      { orgId: organizationId, status: 'pending' },
      { $set: { status: 'revoked' } },
      { session },
    );
    await OrganizationModel.deleteOne({ _id: organizationId }, { session });
    return organization;
  });
  await discardVerificationDocument(deleted);
}
