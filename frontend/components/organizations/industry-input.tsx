"use client";

import { useState } from "react";
import type { IndustryOption } from "@/lib/organizations/industry";

const OTHER = "__other";

export function IndustryField({
  id,
  value,
  onChange,
  onBlur,
  options,
  disabled,
  required,
  invalid,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  options: IndustryOption[];
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  className?: string;
}) {
  const known = options.some((option) => option.code === value);
  const [otherPicked, setOtherPicked] = useState(false);
  const selected = known ? value : value || otherPicked ? OTHER : "";

  return (
    <div className="grid gap-2">
      <select
        id={id}
        value={selected}
        disabled={disabled}
        required={required}
        aria-invalid={invalid}
        onBlur={onBlur}
        className={className}
        onChange={(event) => {
          const next = event.target.value;
          setOtherPicked(next === OTHER);
          onChange(next === OTHER ? "" : next);
        }}
      >
        <option value="">Chọn ngành kinh doanh</option>
        {options.map((option) => (
          <option key={option.code} value={option.code}>
            {option.name}
          </option>
        ))}
        <option value={OTHER}>Ngành khác (tự nhập)</option>
      </select>
      {selected === OTHER && (
        <input
          id={`${id}-other`}
          type="text"
          maxLength={100}
          autoComplete="off"
          placeholder="Ví dụ: Xây dựng"
          aria-label="Tên ngành kinh doanh"
          value={value}
          disabled={disabled}
          required={required}
          aria-invalid={invalid}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
          className={className}
        />
      )}
      {selected === OTHER && (
        <p className="m-0 text-xs leading-5 text-muted-foreground">
          Ngành ngoài danh mục chỉ được dùng để mô tả, AI chưa có bộ tiêu chí riêng cho ngành này.
        </p>
      )}
    </div>
  );
}
