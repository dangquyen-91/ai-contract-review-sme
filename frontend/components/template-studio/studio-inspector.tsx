"use client";
import { Check, ChevronDown, CircleAlert, Minus, Sparkles, X } from "lucide-react";
import type { ContractTemplate } from "@/types/contract-drafts";
import { fieldFormatError } from "@/lib/contract-drafts/field-formats";
import { studioFieldText } from "@/lib/contract-drafts/studio-document";
import type { StudioPresentation } from "./studio-presentation";

export function StudioInspector({
  mode: inspector,
  template,
  input,
  view,
  onClose,
  onJump,
  onChooseField,
  onRecognize,
  recognizing,
}: {
  mode: "fields" | "outline" | null;
  template: ContractTemplate;
  input: Record<string, string>;
  view: StudioPresentation;
  onClose: () => void;
  onJump: (id: string) => void;
  onChooseField: (key: string) => void;
  onRecognize: () => void;
  recognizing: boolean;
}) {
  const { missing, outline, editable, uploaded, showRecognize, canRecognize, recognitionNote } = view;
  // Green only for a field that has a value; an empty optional field is neutral, not done.
  function status(key: string) {
    if (missing.some((item) => item.key === key)) return "missing" as const;
    return input[key]?.trim() ? ("done" as const) : ("absent" as const);
  }
  return (
    <>
      {inspector && (
        <div className="absolute inset-y-16 right-0 z-30 flex w-full max-w-sm flex-col border-l border-slate-200 bg-white shadow-2xl shadow-slate-200/70">
          <header className="flex items-center justify-between border-b border-slate-100 p-5">
            <div>
              <h2 className="text-sm font-semibold">
                {inspector === "fields"
                  ? "Thông tin trên mẫu"
                  : "Mục lục hợp đồng"}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {inspector === "fields"
                  ? "Nhấp để điền trực tiếp vào vị trí tương ứng."
                  : "Di chuyển nhanh giữa các điều khoản."}
              </p>
            </div>
            <button
              type="button"
              aria-label="Đóng bảng thông tin"
              onClick={() => onClose()}
            >
              <X size={17} className="text-slate-400" />
            </button>
          </header>
          {inspector === "fields" && uploaded && (
            <div className="border-b border-slate-100 p-4">
              <p className="text-xs leading-5 text-slate-500">
                Văn bản tải lên đã có thông tin trong lời văn, nên các mục chưa điền
                không bắt buộc và bạn vẫn hoàn tất được. Dùng AI để điền các mục này
                từ văn bản, hoặc bấm từng mục để tự nhập.
              </p>
              {showRecognize && (
                <>
                  <button
                    type="button"
                    disabled={recognizing || !canRecognize}
                    onClick={onRecognize}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                  >
                    <Sparkles size={14} />
                    {recognizing ? "AI đang nhận diện…" : "Nhận diện thông tin bằng AI"}
                  </button>
                  <p className="mt-1.5 text-center text-[11px] text-slate-400">
                    {recognitionNote}
                  </p>
                </>
              )}
            </div>
          )}
          <div className="flex-1 space-y-1 overflow-y-auto p-3">
            {inspector === "outline"
              ? outline.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => onJump(item.id)}
                    className="block w-full rounded-lg px-3 py-3 text-left text-xs leading-5 text-slate-600 hover:bg-slate-50"
                  >
                    {item.text}
                  </button>
                ))
              : template.fields.map((field) => {
                  const state = status(field.key);
                  return (
                  <button
                    type="button"
                    key={field.key}
                    disabled={!editable}
                    onClick={() => onChooseField(field.key)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-slate-50 disabled:opacity-60"
                  >
                    <span
                      className={`grid size-5 shrink-0 place-items-center rounded-full ${state === "missing" ? "bg-amber-50 text-amber-500" : state === "absent" ? "bg-slate-100 text-slate-400" : "bg-emerald-50 text-emerald-600"}`}
                    >
                      {state === "missing" ? (
                        <CircleAlert size={12} />
                      ) : state === "absent" ? (
                        <Minus size={12} />
                      ) : (
                        <Check size={12} />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-slate-600">
                        {field.label}
                      </span>
                      <span className="mt-1 block truncate text-[11px] text-slate-400">
                        {/* Shown as the text shows it: 01/12/2026, 18.000.000, "Xác định thời hạn". */}
                        {(state === "missing" &&
                          fieldFormatError(field, input[field.key] ?? "")) ||
                          (input[field.key]?.trim() &&
                          (field.kind === "items"
                            ? "Đã có bảng hạng mục"
                            : studioFieldText(field.key, input[field.key], template).slice(0, 80))) ||
                          (state === "missing"
                            ? "Cần bổ sung"
                            : "Chưa điền · không bắt buộc")}
                      </span>
                    </span>
                    <ChevronDown
                      size={12}
                      className="ml-auto -rotate-90 text-slate-300"
                    />
                  </button>
                  );
                })}
          </div>
        </div>
      )}
    </>
  );
}
