import type { HydratedDocument } from 'mongoose';
import type { User } from '../../models/user.model';
import type { AccountAccess } from './account.service';

export function toPublicUser(user: HydratedDocument<User>, access: AccountAccess) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl ?? null,
    role: access.role,
    orgId: access.orgId ?? null,
    organizationMembership: access.membership,
    hasCompletedOnboarding: user.hasCompletedOnboarding,
    accountType: user.accountType ?? null,
    emailVerified: Boolean(user.emailVerifiedAt),
    managed: Boolean(user.managedByOrgId),
    mustChangePassword: Boolean(user.mustChangePassword),
  };
}
