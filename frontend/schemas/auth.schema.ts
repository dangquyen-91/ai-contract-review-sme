import { z } from "zod";

const commonPasswords = new Set([
  "123456789012",
  "password1234",
  "admin12345678",
  "qwerty123456",
  "lawscan123456",
]);

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Vui lòng nhập email công việc.")
  .max(254, "Email quá dài.")
  .email("Email chưa đúng định dạng.");

const password = z
  .string()
  .min(12, "Mật khẩu cần ít nhất 12 ký tự.")
  .refine((value) => new TextEncoder().encode(value).length <= 72, "Mật khẩu không được vượt quá 72 byte.")
  .refine((value) => !commonPasswords.has(value.toLowerCase()), "Mật khẩu này quá phổ biến. Hãy chọn mật khẩu khác.");

const registerFields = {
  name: z.string().trim().min(2, "Họ và tên cần ít nhất 2 ký tự.").max(100, "Họ và tên quá dài."),
  email,
  password,
  confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu."),
  accountType: z.enum(["personal", "organization"], { message: "Vui lòng chọn loại tài khoản." }),
};

function validatePasswordConfirmation(
  data: { password: string; confirmPassword: string },
  context: z.RefinementCtx,
) {
  if (data.password !== data.confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Mật khẩu nhập lại chưa khớp." });
  }
}

export const registerFormSchema = z.object(registerFields).superRefine(validatePasswordConfirmation);
export const forgotPasswordFormSchema = z.object({ email });
export const resetPasswordFormSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Vui lòng nhập mã xác minh gồm 6 số."),
  password,
  confirmPassword: registerFields.confirmPassword,
}).superRefine(validatePasswordConfirmation);

export const loginFormSchema = z.object({
  email,
  password: z.string().min(1, "Vui lòng nhập mật khẩu.").refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Mật khẩu không hợp lệ.",
  ),
  remember: z.boolean(),
});

export const authFormSchema = z
  .discriminatedUnion("mode", [
    loginFormSchema.extend({ mode: z.literal("login") }),
    z.object({ ...registerFields, mode: z.literal("register") }),
  ])
  .superRefine((data, context) => {
    if (data.mode === "register") validatePasswordConfirmation(data, context);
  });
