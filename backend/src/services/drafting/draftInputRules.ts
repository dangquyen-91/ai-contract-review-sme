import { ContractTemplate, getTemplate, TemplateCode } from './templates';
import { moneyToCents, validateLineItems } from './line-items';
import { draftFinancialErrors } from './draftFinancialRules';
import { fieldFormatError } from './draftFieldFormats';

/**
 * `complete` checks the values as a finished contract. `requireFilled` also rejects empty fields;
 * completing a draft turns it off, because blanks can be filled in on the downloaded file.
 */
export function inputErrors(
  code: TemplateCode,
  values: Record<string, string>,
  complete: boolean,
  template: ContractTemplate = getTemplate(code),
  requireFilled = complete,
) {
  const errors: string[] = [];
  const fields = new Map(template.fields.map((field) => [field.key, field]));
  for (const key of Object.keys(values))
    if (!fields.has(key)) errors.push(`Trường không hợp lệ: ${key}`);
  for (const field of template.fields) {
    const value = values[field.key]?.trim();
    if (requireFilled && field.required && !value)
      errors.push(`Vui lòng nhập ${field.label.toLowerCase()}`);
    if (!value) continue;
    const allowsZero =
      (['rental', 'office_lease', 'housing_purchase'].includes(code) &&
        field.key === 'depositAmount') ||
      (code === 'sales' &&
        ['vatAmount', 'advanceAmount', 'remainingAmount', 'storageFee', 'penaltyPercent'].includes(
          field.key,
        ));
    if (
      field.kind === 'number' &&
      (!/^\d+(\.\d{1,2})?$/.test(value) ||
        (allowsZero ? Number(value) < 0 : Number(value) <= 0) ||
        Number(value) > 1e15)
    )
      errors.push(`${field.label} phải là số ${allowsZero ? 'không âm' : 'dương'} hợp lệ`);
    if (
      field.kind === 'date' &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value)
    )
      errors.push(`${field.label} không hợp lệ`);
    if (field.options && !field.options.some((option) => option.value === value))
      errors.push(`${field.label} không hợp lệ`);
    if (field.kind === 'items') {
      const table = validateLineItems(value, requireFilled);
      errors.push(...table.errors);
      if (requireFilled && field.required && !table.items.length)
        errors.push('Vui lòng thêm ít nhất một dòng hàng hóa.');
      if (
        complete &&
        table.total &&
        (requireFilled || values.price?.trim()) &&
        (!/^\d+(\.\d{1,2})?$/.test(values.price ?? '') ||
          moneyToCents(table.total) !== moneyToCents(values.price))
      )
        errors.push('Tổng giá trị trước thuế phải khớp với bảng hạng mục.');
    }
    // Text formats are enforced when the draft is finished; temporary edits can still be saved.
    const formatError = complete ? fieldFormatError(field, value) : null;
    if (formatError) errors.push(formatError);
  }
  if (values.startDate && values.endDate && values.endDate < values.startDate)
    errors.push('Ngày kết thúc phải từ ngày bắt đầu trở đi');
  if (
    ['rental', 'office_lease'].includes(code) &&
    values.startDate &&
    values.endDate === values.startDate
  )
    errors.push('Ngày kết thúc thuê phải sau ngày bắt đầu thuê.');
  if (code === 'labor') {
    if (
      complete &&
      /^(công\s*ty|cty|doanh\s*nghiệp|tập\s*đoàn)(\s|$)/i.test(values.partnerName ?? '')
    )
      errors.push(
        'Bên B của hợp đồng lao động phải là tên cá nhân người lao động, không phải tên công ty.',
      );
    if (
      complete &&
      /^(staff|owner|manager|expert|administrator)$/i.test(values.representative ?? '')
    )
      errors.push('Người đại diện phải là họ tên người ký, không phải vai trò tài khoản.');
    if (requireFilled && values.termType === 'fixed' && !values.endDate)
      errors.push('Hợp đồng xác định thời hạn cần ngày kết thúc');
    if (values.termType === 'indefinite' && values.endDate)
      errors.push('Hợp đồng không xác định thời hạn phải để trống ngày kết thúc');
    if (values.termType === 'fixed' && values.startDate && values.endDate) {
      const limit = new Date(values.startDate);
      limit.setUTCFullYear(limit.getUTCFullYear() + 3);
      if (Date.parse(values.endDate) > limit.getTime())
        errors.push('Thời hạn hợp đồng lao động không được quá 36 tháng');
    }
    if (values.partnerBirthDate && values.startDate) {
      const adult = new Date(values.partnerBirthDate);
      adult.setUTCFullYear(adult.getUTCFullYear() + 18);
      if (adult.getTime() > Date.parse(values.startDate))
        errors.push('Mẫu này chỉ dành cho người lao động từ đủ 18 tuổi');
    }
  } else if (requireFilled && fields.has('endDate') && !values.endDate)
    errors.push('Vui lòng nhập ngày kết thúc thực hiện');
  return [...errors, ...draftFinancialErrors(template, values, complete, requireFilled)];
}
