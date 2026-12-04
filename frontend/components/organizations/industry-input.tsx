"use client";

import type { ComponentProps } from "react";

/** A plain text field: the owner types the organization's industry in their own words. */
export function IndustryInput({
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { id: string }) {
  return (
    <input
      type="text"
      maxLength={100}
      autoComplete="off"
      placeholder="Ví dụ: Xây dựng"
      className={className}
      {...props}
    />
  );
}
