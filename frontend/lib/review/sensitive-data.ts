/** Vietnamese names of the backend SENSITIVE_DATA_TYPES, in the order they are shown. */
export const sensitiveDataLabels: Record<string, string> = {
  person_name: "tên cá nhân",
  national_id: "số CCCD/CMND",
  passport: "số hộ chiếu",
  date_of_birth: "ngày sinh",
  phone: "số điện thoại",
  email: "email",
  bank_account: "số tài khoản ngân hàng",
  personal_address: "địa chỉ cá nhân",
  organization_name: "tên tổ chức",
  tax_code: "mã số thuế",
  business_address: "địa chỉ doanh nghiệp",
  contract_number: "số hợp đồng",
  land_certificate: "số giấy chứng nhận quyền sử dụng đất",
  license_plate: "biển số xe",
  money_amount: "số tiền",
};

/** Names of the data a contract type hides from the AI; unknown types are left out. */
export function redactionLabels(policy: readonly string[] | null | undefined): string[] {
  const hidden = new Set(policy ?? []);
  return Object.keys(sensitiveDataLabels)
    .filter((type) => hidden.has(type))
    .map((type) => sensitiveDataLabels[type]);
}
