import Link from "next/link";
import { get, type FieldError, type UseFormReturn } from "react-hook-form";
import { AuthInput } from "./auth-input";
import { AuthPasswordFields } from "./auth-password-fields";
import type { AccountType, AuthFormValues } from "@/types/auth";

const accountTypes: { value: AccountType; label: string; hint: string }[] = [
  { value: "personal", label: "Cá nhân", hint: "Rà soát hợp đồng của riêng bạn" },
  { value: "organization", label: "Tổ chức", hint: "Tạo tổ chức và làm việc cùng đội ngũ" },
];

export function AuthCredentialsFields({
  form,
  isRegister,
  invited,
  inviteQuery,
  accountExists,
  password,
  confirmPassword,
  accountType,
}: {
  form: UseFormReturn<AuthFormValues>;
  isRegister: boolean;
  invited: boolean;
  inviteQuery: string;
  accountExists: boolean;
  password: string;
  confirmPassword: string;
  accountType: AccountType;
}) {
  const {
    register,
    formState: { errors },
  } = form;
  const nameError = get(errors, "name") as FieldError | undefined;

  return (
    <>
      {isRegister && !invited && (
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-2 p-0 text-[11px] font-semibold text-[#253858]">Loại tài khoản</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {accountTypes.map((option) => {
              const selected = accountType === option.value;
              return (
                <label
                  key={option.value}
                  className={`flex cursor-pointer flex-col gap-1 rounded-[10px] border border-solid px-3 py-2.5 transition-colors has-[:focus-visible]:[outline:3px_solid_#8ab8fa] has-[:focus-visible]:outline-offset-2 ${selected ? "border-[#0868ed] bg-[#f1f7ff]" : "border-[#dfe6ef] bg-white hover:border-[#b9cce6]"}`}
                >
                  <span className="flex items-center gap-2 text-[12px] font-semibold text-[#14233c]">
                    <input type="radio" value={option.value} className="m-0 size-[14px] accent-[#0868ed]" {...register("accountType")} />
                    {option.label}
                  </span>
                  <span className="text-[10px] leading-snug text-[#69788e]">{option.hint}</span>
                </label>
              );
            })}
          </div>
          <p className="mb-0 mt-1.5 text-[10px] leading-snug text-[#69788e]">
            Loại tài khoản không thể đổi sau khi đăng ký.
          </p>
        </fieldset>
      )}
      {isRegister && (
        <AuthInput
          id="name"
          label="Họ và tên"
          icon="user"
          autoComplete="name"
          maxLength={100}
          placeholder="Nguyễn Minh Anh"
          error={nameError?.message}
          {...register("name")}
        />
      )}
      <AuthInput
        id="email"
        label="Email công việc"
        icon="mail"
        type="email"
        readOnly={invited}
        autoComplete={invited ? "off" : "email"}
        inputMode="email"
        maxLength={254}
        placeholder="ban@doanhnghiep.vn"
        error={errors.email?.message}
        {...register("email")}
      >
        {invited && (
          <span className="text-[11px] font-normal text-[#69788e]">
            Email này được cố định theo lời mời của tổ chức.
          </span>
        )}
        {accountExists && (
          <Link
            href={`/login${inviteQuery}`}
            className="text-sm font-semibold text-[#0868ed] underline"
          >
            Đăng nhập để nhận lời mời
          </Link>
        )}
      </AuthInput>
      <AuthPasswordFields
        form={form}
        isRegister={isRegister}
        password={password}
        confirmPassword={confirmPassword}
      />
      {!isRegister && (
        <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="w-fit flex items-center gap-[9px] text-[#68778d] text-[length:10px] cursor-pointer [&_input]:w-[15px] [&_input]:h-[15px] [&_input]:accent-[#0868ed] [&_input]:m-0">
          <input type="checkbox" {...register("remember")} />
          <span>Ghi nhớ đăng nhập trên thiết bị này</span>
        </label>
        <Link href={`/forgot-password${inviteQuery}`} className="text-xs font-semibold text-[#0868ed] hover:underline">Quên mật khẩu?</Link>
        </div>
      )}
    </>
  );
}
