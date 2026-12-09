"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/contract-drafts/money-input";
import {
  fieldFormatError,
  fieldInputHint,
} from "@/lib/contract-drafts/field-formats";
import type { TemplateField } from "@/types/contract-drafts";

export function StudioFieldDialog({
  field,
  value,
  onClose,
  onSave,
  unplaced = false,
  canInsert = false,
  onInsert,
}: {
  field: TemplateField;
  value: string;
  /** The field has no place in the text, so saving it does not change the contract. */
  unplaced?: boolean;
  /** The user has put the cursor in the text, so the field can be inserted there. */
  canInsert?: boolean;
  onInsert?: (value: string) => void;
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const formatError = fieldFormatError(field, text);
  const showError = Boolean(formatError);
  const hint = fieldInputHint(field.key);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{field.label}</DialogTitle>
          <DialogDescription>
            {unplaced
              ? "Mục này chưa có trên văn bản. Bạn có thể chèn nó vào chỗ con trỏ đang đặt (hoặc thay cho đoạn chữ đang chọn), hoặc chỉ lưu giá trị mà không thay đổi nội dung hợp đồng."
              : "Thông tin này được cập nhật đồng thời ở những vị trí tương ứng trên mẫu."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (formatError) return;
            onSave(text.trim());
          }}
        >
          {field.kind === "textarea" ? (
            <textarea
              aria-label={field.label}
              aria-invalid={showError || undefined}
              aria-describedby={showError ? "studio-field-error" : undefined}
              className="min-h-32 rounded-xl border border-slate-200 p-3 text-sm leading-6 outline-none focus:border-blue-400"
              autoFocus
              value={text}
              maxLength={4000}
              onChange={(event) => setText(event.target.value)}
              placeholder={field.placeholder}
            />
          ) : field.options ? (
            <select
              aria-label={field.label}
              className="rounded-xl border border-slate-200 p-3 text-sm"
              value={text}
              onChange={(event) => setText(event.target.value)}
            >
              <option value="">Chọn thông tin</option>
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : field.kind === "number" ? (
            <MoneyInput
              id={`studio-value-${field.key}`}
              ariaLabel={field.label}
              value={text}
              onValueChange={setText}
            />
          ) : (
            <Input
              autoFocus
              aria-label={field.label}
              aria-invalid={showError || undefined}
              aria-describedby={showError ? "studio-field-error" : undefined}
              type={field.kind === "date" ? "date" : "text"}
              inputMode={field.kind === "date" ? undefined : hint.inputMode}
              value={text}
              maxLength={4000}
              onChange={(event) => setText(event.target.value)}
              placeholder={field.placeholder ?? hint.placeholder}
            />
          )}
          {showError && (
            <p
              id="studio-field-error"
              role="alert"
              className="-mt-2 text-xs leading-5 text-red-600"
            >
              {formatError}
            </p>
          )}
          {field.help && (
            <p className="text-xs leading-5 text-slate-500">{field.help}</p>
          )}
          {unplaced && onInsert && !canInsert && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
              Để chèn vào văn bản, hãy đóng hộp này, bấm vào chỗ muốn chèn trên
              văn bản rồi mở lại mục này.
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            {unplaced && onInsert ? (
              <>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={Boolean(formatError)}
                >
                  Chỉ lưu giá trị
                </Button>
                <Button
                  type="button"
                  disabled={!canInsert || !text.trim() || Boolean(formatError)}
                  onClick={() => onInsert(text.trim())}
                >
                  Chèn vào văn bản
                </Button>
              </>
            ) : (
              <Button type="submit" disabled={Boolean(formatError)}>
                Lưu thông tin
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
