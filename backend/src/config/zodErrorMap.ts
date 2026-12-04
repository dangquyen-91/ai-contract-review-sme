import { z, ZodIssueCode, type ZodErrorMap } from 'zod';

/**
 * Vietnamese defaults for validation errors. A schema that sets its own message keeps it;
 * this only replaces Zod's English fallback text shown to users.
 */
const vietnameseErrorMap: ZodErrorMap = (issue, ctx) => {
  switch (issue.code) {
    case ZodIssueCode.invalid_type:
      return { message: issue.received === 'undefined' ? 'Thiếu thông tin bắt buộc.' : 'Kiểu dữ liệu không hợp lệ.' };
    case ZodIssueCode.unrecognized_keys:
      return { message: `Trường không được hỗ trợ: ${issue.keys.join(', ')}.` };
    case ZodIssueCode.invalid_enum_value:
    case ZodIssueCode.invalid_literal:
    case ZodIssueCode.invalid_union:
    case ZodIssueCode.invalid_union_discriminator:
      return { message: 'Giá trị không hợp lệ.' };
    case ZodIssueCode.invalid_string:
      return { message: issue.validation === 'email' ? 'Email chưa đúng định dạng.' : 'Định dạng không hợp lệ.' };
    case ZodIssueCode.too_small:
      if (issue.type === 'string') return { message: `Cần ít nhất ${issue.minimum} ký tự.` };
      if (issue.type === 'array') return { message: `Cần ít nhất ${issue.minimum} mục.` };
      return { message: `Giá trị phải từ ${issue.minimum} trở lên.` };
    case ZodIssueCode.too_big:
      if (issue.type === 'string') return { message: `Tối đa ${issue.maximum} ký tự.` };
      if (issue.type === 'array') return { message: `Tối đa ${issue.maximum} mục.` };
      return { message: `Giá trị không được vượt quá ${issue.maximum}.` };
    case ZodIssueCode.invalid_date:
      return { message: 'Ngày không hợp lệ.' };
    case ZodIssueCode.not_multiple_of:
    case ZodIssueCode.not_finite:
      return { message: 'Giá trị số không hợp lệ.' };
    default:
      return { message: ctx.defaultError === 'Invalid input' ? 'Dữ liệu không hợp lệ.' : ctx.defaultError };
  }
};

z.setErrorMap(vietnameseErrorMap);
