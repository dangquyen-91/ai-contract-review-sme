import { Schema, model, InferSchemaType } from 'mongoose';

export const PLATFORM_ROLES = ['administrator', 'manager', 'expert'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

const userSchema = new Schema(
  {
    platformRole: { type: String, enum: PLATFORM_ROLES, index: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    avatarUrl: String,
    avatarPublicId: { type: String, select: false },
    hasPassword: Boolean,
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    isActive: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
    hasCompletedOnboarding: { type: Boolean, default: false },
    // Chosen once at sign-up: a personal account never creates an organization, and an
    // organization account finishes onboarding only by creating one.
    accountType: { type: String, enum: ['personal', 'organization'], default: null },
    permissionsVersion: { type: Number, default: 0 },
    authVersion: { type: Number, default: 0 },
    emailVerifiedAt: { type: Date, default: null },
    googleSubject: { type: String, unique: true, sparse: true, select: false },
    // Digits of tax codes a Manager took back from this Owner; they cannot register them again.
    blockedTaxCodes: { type: [String], default: undefined, select: false },
    // Internal accounts: created by this organization's Owner, who also resets their password.
    managedByOrgId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
  },
  { timestamps: true },
);

export type User = InferSchemaType<typeof userSchema>;
export const UserModel = model('User', userSchema);
