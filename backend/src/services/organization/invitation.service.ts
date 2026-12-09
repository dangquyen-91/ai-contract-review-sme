import { createHash, randomBytes } from 'crypto';
import mongoose, { ClientSession, Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { OrganizationInvitationModel } from '../../models/organizationInvitation.model';
import { OrganizationModel } from '../../models/organization.model';
import { UserModel } from '../../models/user.model';
import { MembershipModel } from '../../models/membership.model';
import { countMembers, findMembership } from '../identity/account.service';
import { ensureInvitationEmailConfigured, sendInvitationEmail } from './invitationEmail.service';
import bcrypt from 'bcryptjs';
import {
  CreateInternalMemberInput,
  CreateInvitationInput,
} from '../../validations/invitation.validation';
import { accountDomainFor, internalEmail, temporaryPassword } from '../../utils/internalAccount';
import {
  assertMemberCapacity,
  lockSubscriptionOrganization,
} from '../billing/subscription.service';

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** The account finished setup as personal (or is already set up), so it can no longer join an organization. */
const isSetUpPersonal = (user: { accountType?: string | null; hasCompletedOnboarding?: boolean | null }) =>
  user.accountType === 'personal' || Boolean(user.hasCompletedOnboarding);

async function assertCanJoinOrganization(
  user: { _id: unknown; platformRole?: string | null } | null,
  targetOrgId: string,
  session?: ClientSession,
) {
  if (!user) return;
  if (user.platformRole) {
    throw AppError.conflict('Chỉ tài khoản cá nhân mới tham gia được tổ chức.');
  }
  const membership = await MembershipModel.findOne({ userId: user._id }).session(session ?? null);
  if (!membership) return;
  if (membership.orgId.toString() === targetOrgId) {
    throw AppError.conflict('Người dùng này đã là thành viên.');
  }
  throw AppError.conflict('Người dùng này đã thuộc tổ chức khác.');
}

async function requireOwner(userId: string, orgId: string, session?: ClientSession) {
  const [user, membership] = await Promise.all([
    UserModel.exists({ _id: userId, isActive: true }).session(session ?? null),
    findMembership(userId, orgId, session),
  ]);
  if (!user || membership?.role !== 'owner') {
    throw AppError.forbidden('Chỉ chủ tổ chức được quản lý lời mời và thành viên.');
  }
  const org = await OrganizationModel.findById(orgId).session(session ?? null);
  if (!org) throw AppError.notFound('Không tìm thấy tổ chức.');
  return org;
}

export async function getPendingInvitation(token: string, email?: string, session?: ClientSession) {
  const invitation = await OrganizationInvitationModel.findOne({
    tokenHash: hashToken(token),
    status: 'pending',
    expiresAt: { $gt: new Date() },
  }).session(session ?? null);
  if (!invitation)
    throw AppError.badRequest('Lời mời không hợp lệ, đã hết hạn, đã bị thu hồi hoặc đã được sử dụng.');
  if (invitation.role !== 'staff') throw AppError.badRequest('Tổ chức chỉ được mời Staff.');
  if (email !== undefined && invitation.email !== email.trim().toLowerCase()) {
    throw AppError.forbidden('Vui lòng đăng nhập bằng email đã nhận lời mời.');
  }
  const organization = await OrganizationModel.findById(invitation.orgId).session(session ?? null);
  if (!organization) throw AppError.badRequest('Tổ chức gửi lời mời không còn tồn tại.');
  return { invitation, organization };
}

export async function previewInvitation(token: string) {
  const { invitation, organization } = await getPendingInvitation(token);
  return {
    organizationName: organization.name,
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt,
  };
}

export async function createInvitation(
  userId: string,
  orgId: string,
  input: CreateInvitationInput,
) {
  const organization = await requireOwner(userId, orgId);
  if (input.role !== 'staff') {
    throw AppError.badRequest('Chủ tổ chức chỉ được mời Staff.');
  }
  ensureInvitationEmailConfigured();
  // Organizations only take new accounts: the invitee must sign up with the invited email.
  if (await UserModel.exists({ email: input.email })) {
    throw AppError.conflict(
      'Email này đã có tài khoản LawScan nên không thể mời vào tổ chức. Vui lòng nhập một email khác chưa đăng ký.',
      'EMAIL_ALREADY_REGISTERED',
    );
  }
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  let invitation;
  try {
    invitation = await mongoose.connection.transaction(async (session) => {
      await lockSubscriptionOrganization(orgId, session);
      await OrganizationInvitationModel.updateMany(
        {
          orgId,
          email: input.email,
          status: 'pending',
          expiresAt: { $lte: new Date() },
        },
        { $set: { status: 'expired' } },
        { session },
      );
      await assertMemberCapacity(orgId, session);
      const [created] = await OrganizationInvitationModel.create(
        [
          {
            orgId,
            email: input.email,
            role: input.role,
            invitedBy: userId,
            tokenHash: hashToken(token),
            expiresAt,
          },
        ],
        { session },
      );
      return created;
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw AppError.conflict(
        'Email này đã có lời mời đang chờ. Vui lòng thu hồi lời mời cũ trước khi gửi lại.',
      );
    }
    throw error;
  }
  try {
    await sendInvitationEmail({ ...input, organizationName: organization.name, token, expiresAt });
  } catch (error) {
    await OrganizationInvitationModel.updateOne(
      { _id: invitation._id, status: 'pending' },
      {
        $set: { status: 'delivery_failed' },
      },
    );
    throw error;
  }
  // Never return the raw token or its hash to the owner.
  return {
    id: invitation.id,
    orgId,
    email: input.email,
    role: input.role,
    status: invitation.status,
    expiresAt,
    createdAt: invitation.createdAt,
  };
}

export async function listInvitations(userId: string, orgId: string, page: number, limit: number) {
  await requireOwner(userId, orgId);
  const [items, total] = await Promise.all([
    OrganizationInvitationModel.find({ orgId })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    OrganizationInvitationModel.countDocuments({ orgId }),
  ]);
  return {
    items: items.map((item) => ({
      ...item,
      status: item.status === 'pending' && item.expiresAt <= new Date() ? 'expired' : item.status,
    })),
    total,
  };
}

export async function revokeInvitation(userId: string, orgId: string, invitationId: string) {
  await requireOwner(userId, orgId);
  const invitation = await OrganizationInvitationModel.findOneAndUpdate(
    {
      _id: invitationId,
      orgId,
      status: 'pending',
    },
    { $set: { status: 'revoked' } },
    { new: true },
  );
  if (!invitation) throw AppError.conflict('Không tìm thấy lời mời đang chờ.');
  return invitation;
}

export async function listMembers(userId: string, orgId: string, page: number, limit: number) {
  const organization = await requireOwner(userId, orgId);
  const [memberships, total] = await Promise.all([
    MembershipModel.find({ orgId })
      .populate<{
        userId: {
          _id: unknown;
          name: string;
          email: string;
          isActive: boolean;
          managedByOrgId?: unknown;
        } | null;
      }>('userId', 'name email isActive managedByOrgId')
      .sort({ joinedAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    countMembers(orgId),
  ]);
  return {
    items: memberships
      .filter((membership) => membership.userId)
      .map((membership) => ({
        id: String(membership.userId!._id),
        name: membership.userId!.name,
        email: membership.userId!.email,
        role: membership.role,
        isActive: membership.userId!.isActive,
        managed: Boolean(membership.userId!.managedByOrgId),
      })),
    total,
    // Login domain for internal accounts, or the one the first account would get.
    accountDomain: organization.accountDomain ?? accountDomainFor(organization.name),
  };
}

export async function removeMember(ownerId: string, orgId: string, memberId: string) {
  await mongoose.connection.transaction(async (session) => {
    await requireOwner(ownerId, orgId, session);
    await lockSubscriptionOrganization(orgId, session);
    const membership = await findMembership(memberId, orgId, session);
    const member = membership ? await UserModel.findById(memberId).session(session) : null;
    if (!membership || !member) throw AppError.notFound('Không tìm thấy thành viên trong tổ chức.');
    if (member.id === ownerId || membership.role === 'owner') {
      throw AppError.conflict('Không thể xóa chủ tổ chức.');
    }
    await detachMember(orgId, membership._id, member, session);
  });
}

/** Ends a membership; the user keeps their account but must refresh their session. */
async function detachMember(
  orgId: string,
  membershipId: Types.ObjectId,
  member: { _id: Types.ObjectId; email: string; managedByOrgId?: Types.ObjectId | null },
  session: ClientSession,
) {
  await MembershipModel.deleteOne({ _id: membershipId }, { session });
  if (member.managedByOrgId) {
    // An internal account exists only for this organization: lock it and end its sessions.
    await UserModel.updateOne(
      { _id: member._id },
      { $set: { isActive: false }, $inc: { permissionsVersion: 1, authVersion: 1 } },
      { session },
    );
  } else {
    // The user stays onboarded and continues in their personal workspace.
    await UserModel.updateOne({ _id: member._id }, { $inc: { permissionsVersion: 1 } }, { session });
  }
  // A previous pending link must not silently restore access after leaving.
  await OrganizationInvitationModel.updateMany(
    { orgId, email: member.email, status: 'pending' },
    { $set: { status: 'revoked' } },
    { session },
  );
  // Contracts, reviews, chat, subscriptions and already consumed quota belong to the organization.
}

export async function listReceivedInvitations(userId: string) {
  const user = await UserModel.findOne({ _id: userId, isActive: true });
  if (!user) throw AppError.unauthorized();
  // A personal account cannot join an organization, so it is offered no invitation.
  if (isSetUpPersonal(user)) return [];
  const invitations = await OrganizationInvitationModel.find({
    email: user.email,
    role: 'staff',
    status: 'pending',
    expiresAt: { $gt: new Date() },
  })
    .sort({ createdAt: -1 })
    .populate('orgId', 'name')
    .lean();
  return invitations
    .filter((item) => item.orgId)
    .map((item) => ({
      id: item._id.toString(),
      organizationName: (item.orgId as unknown as { name: string }).name,
      role: item.role,
      expiresAt: item.expiresAt,
    }));
}

export async function declineReceivedInvitation(userId: string, invitationId: string) {
  const user = await UserModel.findOne({ _id: userId, isActive: true });
  if (!user) throw AppError.unauthorized();
  const result = await OrganizationInvitationModel.updateOne(
    { _id: invitationId, email: user.email, status: 'pending', expiresAt: { $gt: new Date() } },
    { $set: { status: 'declined' } },
  );
  if (result.modifiedCount !== 1) throw AppError.badRequest('Lời mời không còn hiệu lực.');
}

export async function acceptInvitation(userId: string, token?: string, invitationId?: string) {
  return mongoose.connection.transaction(async (session) => {
    const user = await UserModel.findOne({ _id: userId, isActive: true }).session(session);
    if (!user) throw AppError.unauthorized();
    const invitation = invitationId
      ? await OrganizationInvitationModel.findOne({
          _id: invitationId,
          email: user.email,
          status: 'pending',
          expiresAt: { $gt: new Date() },
        }).session(session)
      : (await getPendingInvitation(token ?? '', user.email, session)).invitation;
    if (!invitation || invitation.role !== 'staff')
      throw AppError.badRequest('Lời mời không còn hiệu lực.');
    await assertCanJoinOrganization(user, invitation.orgId.toString(), session);
    // Only a new account that signed up through the invitation, created after it was sent and not yet
    // set up, may join; an account set up as personal never does.
    if (isSetUpPersonal(user) || user.createdAt < invitation.createdAt) {
      throw AppError.conflict(
        'Lời mời chỉ dành cho tài khoản mới đăng ký bằng email được mời. Tài khoản cá nhân đã có không thể tham gia tổ chức.',
        'PERSONAL_ACCOUNT_CANNOT_JOIN',
      );
    }
    // Writing the organization serializes acceptance against organization deletion.
    const organization = await OrganizationModel.findOneAndUpdate(
      { _id: invitation.orgId },
      { $inc: { __v: 1 } },
      { session, new: true },
    );
    if (!organization) throw AppError.conflict('Tổ chức không còn tồn tại.');
    await assertMemberCapacity(invitation.orgId.toString(), session);
    const consumed = await OrganizationInvitationModel.updateOne(
      {
        _id: invitation._id,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      },
      { $set: { status: 'accepted', acceptedBy: user._id, acceptedAt: new Date() } },
      { session },
    );
    if (consumed.modifiedCount !== 1) throw AppError.conflict('Lời mời không còn hiệu lực.');
    try {
      await MembershipModel.create(
        [
          {
            userId: user._id,
            orgId: invitation.orgId,
            role: invitation.role,
            invitedBy: invitation.invitedBy,
          },
        ],
        { session },
      );
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw AppError.conflict('Bạn đã thuộc một tổ chức.');
      }
      throw error;
    }
    const updated = await UserModel.findOneAndUpdate(
      { _id: userId, isActive: true },
      { $set: { hasCompletedOnboarding: true }, $inc: { permissionsVersion: 1 } },
      { new: true, session },
    );
    if (!updated) throw AppError.unauthorized();
    // Retain the old personal workspace and its data; joining does not transfer private contracts.
    return updated;
  });
}

/** Gives the organization a login domain for internal accounts the first time it needs one. */
async function ensureAccountDomain(orgId: string) {
  const organization = await OrganizationModel.findById(orgId).select('name accountDomain');
  if (!organization) throw AppError.notFound('Không tìm thấy tổ chức.');
  if (organization.accountDomain) return organization.accountDomain;
  const base = accountDomainFor(organization.name);
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const candidate = attempt === 1 ? base : `${base}-${attempt}`;
    try {
      const claimed = await OrganizationModel.findOneAndUpdate(
        { _id: orgId, accountDomain: null },
        { $set: { accountDomain: candidate } },
        { new: true },
      );
      // Another request may have set it first; use whichever value won.
      if (!claimed) return (await OrganizationModel.findById(orgId).select('accountDomain'))!.accountDomain!;
      return candidate;
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  throw AppError.conflict('Không tạo được tên miền đăng nhập cho tổ chức. Vui lòng thử lại.');
}

/**
 * Creates a Staff account that the Owner manages, for staff without a real mailbox.
 * The temporary password is returned once and must be changed at first sign-in.
 */
export async function createInternalMember(
  ownerId: string,
  orgId: string,
  input: CreateInternalMemberInput,
) {
  await requireOwner(ownerId, orgId);
  const domain = await ensureAccountDomain(orgId);
  const email = internalEmail(input.username, domain);
  const password = temporaryPassword();
  const passwordHash = await bcrypt.hash(password, 10);
  try {
    const user = await mongoose.connection.transaction(async (session) => {
      await requireOwner(ownerId, orgId, session);
      await lockSubscriptionOrganization(orgId, session);
      if (await UserModel.exists({ email }).session(session)) {
        throw AppError.conflict(
          'Tên đăng nhập này đã được dùng trong tổ chức. Vui lòng chọn tên khác.',
          'USERNAME_TAKEN',
        );
      }
      await assertMemberCapacity(orgId, session);
      const now = new Date();
      const [created] = await UserModel.create(
        [
          {
            name: input.name,
            email,
            passwordHash,
            hasPassword: true,
            emailVerifiedAt: now,
            hasCompletedOnboarding: true,
            managedByOrgId: orgId,
            mustChangePassword: true,
          },
        ],
        { session },
      );
      await MembershipModel.create(
        [{ userId: created._id, orgId, role: 'staff', invitedBy: ownerId, joinedAt: now }],
        { session },
      );
      return created;
    });
    return {
      member: {
        id: user.id,
        name: user.name,
        email,
        role: 'staff' as const,
        isActive: true,
        managed: true,
      },
      loginEmail: email,
      temporaryPassword: password,
    };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw AppError.conflict(
        'Tên đăng nhập này đã được dùng trong tổ chức. Vui lòng chọn tên khác.',
        'USERNAME_TAKEN',
      );
    }
    throw error;
  }
}

/** Issues a new temporary password for an internal account and signs it out everywhere. */
export async function resetInternalMemberPassword(ownerId: string, orgId: string, memberId: string) {
  await requireOwner(ownerId, orgId);
  const membership = await findMembership(memberId, orgId);
  const member = membership
    ? await UserModel.findOne({ _id: memberId, managedByOrgId: orgId, isActive: true }).select('email')
    : null;
  if (!membership || !member) {
    throw AppError.notFound('Không tìm thấy tài khoản nội bộ trong tổ chức.');
  }
  const password = temporaryPassword();
  await UserModel.updateOne(
    { _id: member._id },
    {
      $set: { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true },
      $inc: { authVersion: 1, permissionsVersion: 1 },
    },
  );
  return { id: member.id, loginEmail: member.email, temporaryPassword: password };
}
