import { AppError } from '../../errors/AppError';

export const PERSONAL_REVIEW_TYPES = ['life_insurance', 'housing_purchase', 'labor'] as const;
export const BUSINESS_REVIEW_TYPES = ['sales', 'labor', 'service', 'office_lease'] as const;

export function assertPersonalReviewContract(type: string, ourParty?: string | null) {
  if (!PERSONAL_REVIEW_TYPES.some((allowedType) => allowedType === type)) {
    throw AppError.badRequest('Tài khoản cá nhân chỉ rà soát được hợp đồng bảo hiểm, mua bán nhà ở và lao động.');
  }
  if (type === 'labor' && ourParty !== 'employee') {
    throw AppError.badRequest('Tài khoản cá nhân chỉ rà soát hợp đồng lao động ở vai trò người lao động.');
  }
}

export function assertBusinessReviewContract(type: string) {
  if (!BUSINESS_REVIEW_TYPES.some((allowedType) => allowedType === type)) {
    throw AppError.badRequest('Tài khoản doanh nghiệp chỉ rà soát được hợp đồng mua bán, lao động, dịch vụ và thuê văn phòng.');
  }
}

export function assertAccountReviewPolicy(isPersonal: boolean, type: string, ourParty?: string | null) {
  if (isPersonal) assertPersonalReviewContract(type, ourParty);
  else assertBusinessReviewContract(type);
}
