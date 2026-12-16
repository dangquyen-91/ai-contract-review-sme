import { z } from 'zod';
import { hasValidTaxCheckDigit } from '../utils/taxCode';
import { VERIFICATION_STATUSES } from '../models/organization.model';
import {
  findVietnamAddress,
  normalizeVietnamAddress,
} from '../services/organization/vietnamAddress';

export const listOrganizationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).default(''),
  industry: z.string().trim().max(100).default(''),
  verification: z.enum(VERIFICATION_STATUSES).optional(),
});

const vietnamAddressSchema = z
  .object({
    provinceCode: z
      .string()
      .trim()
      .regex(/^\d{2}$/, 'Vui lòng chọn tỉnh/thành phố.'),
    wardCode: z
      .string()
      .trim()
      .regex(/^\d{5}$/, 'Vui lòng chọn xã/phường/đặc khu.'),
    addressLine: z
      .string()
      .trim()
      .min(2, 'Vui lòng nhập địa chỉ chi tiết.')
      .max(300, 'Địa chỉ chi tiết tối đa 300 ký tự.'),
  })
  .strict()
  .refine((value) => Boolean(findVietnamAddress(value.provinceCode, value.wardCode)), {
    path: ['wardCode'],
    message: 'Xã/phường không thuộc tỉnh/thành phố đã chọn.',
  });

// A catalog code (fnb, retail…) or the owner's own wording for an industry the catalog lacks.
const industrySchema = z
  .string()
  .trim()
  .min(2, 'Vui lòng nhập ngành kinh doanh.')
  .max(100, 'Ngành kinh doanh tối đa 100 ký tự.');

const taxCodeSchema = z
  .string()
  .trim()
  .regex(
    /^\d{10}(?:-?\d{3})?$/,
    'Mã số thuế gồm 10 chữ số hoặc 10 chữ số và mã chi nhánh 3 chữ số.',
  )
  .refine(hasValidTaxCheckDigit, 'Mã số thuế không hợp lệ. Vui lòng kiểm tra lại từng chữ số.');

export const createOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(200),
    taxCode: taxCodeSchema,
    industry: industrySchema,
    addressDetails: vietnamAddressSchema,
  })
  .transform(({ addressDetails, ...input }) => ({
    ...input,
    ...normalizeVietnamAddress(addressDetails),
  }));

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(200).optional(),
    taxCode: taxCodeSchema.optional(),
    addressDetails: vietnamAddressSchema.optional(),
    industry: industrySchema.optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, 'Vui lòng cập nhật ít nhất một trường.')
  .transform(({ addressDetails, ...input }) => ({
    ...input,
    ...(addressDetails ? normalizeVietnamAddress(addressDetails) : {}),
  }));

export const reviewVerificationSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    submittedAt: z.coerce.date(),
    reason: z.string().trim().max(500, 'Lý do tối đa 500 ký tự.').optional(),
  })
  .strict()
  .refine((input) => input.decision === 'approve' || (input.reason?.length ?? 0) >= 5, {
    path: ['reason'],
    message: 'Vui lòng nhập lý do (ít nhất 5 ký tự).',
  });

export const releaseTaxCodeSchema = z
  .object({
    // The tax code the Manager saw; a changed one is never released unseen.
    taxCode: z.string().trim().min(1).max(20),
    reason: z.string().trim().min(5, 'Vui lòng nhập lý do (ít nhất 5 ký tự).').max(500, 'Lý do tối đa 500 ký tự.'),
  })
  .strict();

export const organizationIdParamSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Mã tổ chức không hợp lệ.'),
});

export type ReviewVerificationInput = z.infer<typeof reviewVerificationSchema>;
export type ReleaseTaxCodeInput = z.infer<typeof releaseTaxCodeSchema>;
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
