import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from '../errors/AppError';
import { RoleCode } from '../models/role.model';
import { UserModel } from '../models/user.model';
import { loadAccess, PERSONAL_ROLES } from '../services/identity/account.service';

export type UserRole = RoleCode;

export interface AccessTokenPayload {
  sub: string; // user id
  role: UserRole;
  orgId?: string;
  permissionsVersion?: number;
  workspace?: 'personal' | 'organization';
}

export type OrganizationAccessTokenPayload = AccessTokenPayload & { orgId: string };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

/** With a temporary password, only reading the profile and changing the password are allowed. */
function allowedBeforePasswordChange(req: Request) {
  const path = (req.originalUrl.split('?')[0] ?? '').replace(/\/+$/, '');
  return (
    (req.method === 'GET' && path === '/api/v1/profile') ||
    (req.method === 'POST' && path === '/api/v1/profile/password')
  );
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(AppError.unauthorized('Vui lòng đăng nhập để tiếp tục.'));
  }

  const token = header.slice('Bearer '.length);

  let payload: AccessTokenPayload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    if (!payload.sub || !/^[a-f\d]{24}$/i.test(payload.sub)) throw new Error('Invalid subject');
  } catch {
    return next(AppError.unauthorized('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'));
  }
  try {
    const user = await UserModel.findOne({ _id: payload.sub, isActive: true });
    if (!user) return next(AppError.unauthorized('Tài khoản đã bị khóa hoặc không còn tồn tại.'));
    if (!user.emailVerifiedAt)
      return next(AppError.forbidden('Vui lòng đăng nhập lại để xác minh email.'));
    if (user.mustChangePassword && !allowedBeforePasswordChange(req))
      return next(
        AppError.forbidden('Vui lòng đổi mật khẩu tạm trước khi tiếp tục.', 'PASSWORD_CHANGE_REQUIRED'),
      );
    const { role, orgId } = await loadAccess(user);
    // Stale tokens must not keep old organization access or silently switch context.
    if (
      payload.role !== role ||
      payload.orgId !== orgId ||
      (payload.permissionsVersion ?? 0) !== (user.permissionsVersion ?? 0)
    ) {
      return next(AppError.unauthorized('Quyền của tài khoản vừa thay đổi. Vui lòng tải lại trang.'));
    }
    if (payload.workspace === 'personal') {
      // A personal-workspace token issued before organization accounts lost that workspace:
      // a refresh drops it and returns to the organization.
      if (!PERSONAL_ROLES.includes(role))
        return next(AppError.unauthorized('Quyền của tài khoản vừa thay đổi. Vui lòng tải lại trang.'));
      req.user = { sub: user.id, role: 'user', workspace: 'personal' };
    } else {
      req.user = { sub: user.id, role, orgId, workspace: payload.workspace };
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

export function getOrganizationUser(req: Request): OrganizationAccessTokenPayload {
  if (!req.user) throw AppError.unauthorized();
  if (!req.user.orgId) throw AppError.forbidden('Vui lòng tạo hoặc tham gia tổ chức trước.');
  if (!['owner', 'staff'].includes(req.user.role)) throw AppError.forbidden('Chỉ Owner và Staff thuộc không gian tổ chức.');
  return req.user as OrganizationAccessTokenPayload;
}

// Contract storage and billing share a scope key. Standalone personal accounts
// use their own ID, without changing membership or the authenticated token.
export function getContractUser(req: Request): OrganizationAccessTokenPayload {
  if (!req.user) throw AppError.unauthorized();
  if (req.user.orgId && ['owner', 'staff'].includes(req.user.role)) return req.user as OrganizationAccessTokenPayload;
  if (req.user.role !== 'user') throw AppError.forbidden('Vui lòng tạo hoặc tham gia tổ chức trước.');
  return { ...req.user, orgId: req.user.sub };
}
