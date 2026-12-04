import { OAuth2Client } from 'google-auth-library';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../../config/env';
import { AppError } from '../../errors/AppError';
import { UserModel } from '../../models/user.model';
import { googleLoginSchema } from '../../validations/auth.validation';
import { getPendingInvitation } from '../organization/invitation.service';
import { sessionFor } from './auth.service';

const client = new OAuth2Client();
const INVALID_CREDENTIAL = 'Không xác thực được tài khoản Google. Hãy tải lại trang và đăng nhập lại.';

export async function googleLogin(input: z.infer<typeof googleLoginSchema>) {
  if (!env.GOOGLE_CLIENT_ID)
    throw new AppError('Máy chủ chưa cấu hình đăng nhập Google. Vui lòng liên hệ quản trị viên.', 503);
  const ticket = await client
    .verifyIdToken({
      idToken: input.credential,
      audience: env.GOOGLE_CLIENT_ID,
    })
    .catch(() => {
      throw AppError.unauthorized(INVALID_CREDENTIAL);
    });
  const payload = ticket.getPayload();
  if (
    !payload?.sub ||
    !payload.email ||
    !payload.email_verified ||
    (payload as unknown as { nonce?: string }).nonce !== input.nonce
  ) {
    throw AppError.unauthorized(INVALID_CREDENTIAL);
  }
  const email = payload.email.trim().toLowerCase();
  // Third-party email ownership is not guaranteed by Google's email_verified alone.
  if (!email.endsWith('@gmail.com') && !payload.hd) {
    throw AppError.forbidden(
      'Email này cần xác minh bằng cách đăng nhập hoặc đăng ký với mật khẩu bên dưới.',
    );
  }
  if (input.invitationToken) await getPendingInvitation(input.invitationToken, email);

  let user = await UserModel.findOne({ googleSubject: payload.sub }).select('+googleSubject');
  if (user && user.email !== email) {
    throw AppError.conflict('Email Google đã thay đổi. Hãy đăng nhập bằng email cũ của bạn.');
  }
  if (!user) {
    user = await UserModel.findOne({ email }).select('+googleSubject');
    if (user) {
      if (!user.isActive) throw AppError.unauthorized('Email hoặc mật khẩu không đúng.');
      // Do not let an unverified pre-registration inherit Google ownership and keep an attacker's password.
      if (!user.emailVerifiedAt)
        throw AppError.conflict(
          'Email đã có tài khoản chưa xác minh. Hãy đăng nhập bằng mật khẩu bên dưới và xác minh OTP trước.',
        );
      if (user.googleSubject && user.googleSubject !== payload.sub) {
        throw AppError.conflict('Email này đã liên kết với một tài khoản Google khác.');
      }
      const linked = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          isActive: true,
          $or: [{ googleSubject: { $exists: false } }, { googleSubject: payload.sub }],
        },
        { $set: { googleSubject: payload.sub, hasPassword: user.hasPassword ?? true } },
        { new: true },
      );
      if (!linked) throw AppError.conflict('Tài khoản vừa thay đổi. Vui lòng đăng nhập lại.');
      user = linked;
    } else {
      try {
        user = await UserModel.create({
          email,
          name: (payload.name || email.split('@')[0]).slice(0, 100),
          googleSubject: payload.sub,
          hasPassword: false,
          emailVerifiedAt: new Date(),
          // A Google-only account has no user-known password; existing password auth stays unchanged.
          passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
        });
      } catch (error) {
        if ((error as { code?: number }).code === 11000)
          throw AppError.conflict('Tài khoản vừa được tạo. Vui lòng đăng nhập lại.');
        throw error;
      }
    }
  }
  if (!user.isActive || !user.emailVerifiedAt) throw AppError.unauthorized('Email hoặc mật khẩu không đúng.');
  return sessionFor(user, input.remember === true);
}
