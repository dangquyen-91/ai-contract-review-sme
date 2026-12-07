"use client";

import { Columns2, FileText, ListChecks } from "lucide-react";
import type { VerificationController } from "@/hooks/expert-verification/use-verification-controller";
import { cn } from "@/lib/utils";

const segment = (selected: boolean) =>
  cn(
    "inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-ui-meta font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none [&>svg]:size-4",
    selected ? "bg-card text-primary shadow-[0_1px_3px_rgba(20,33,61,0.1)]" : "text-muted-foreground hover:text-foreground",
  );
const group = "inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted p-[3px]";

export function VerificationViewControls({ controller }: { controller: VerificationController }) {
  const { pane, setPane, viewMode, setViewMode } = controller;
  return (
    <>
      <div role="group" aria-label="Chọn nội dung đối chiếu" className={`${group} lg:hidden`}>
        {([{ value: "findings", label: "Điểm cần kiểm tra", Icon: ListChecks }, { value: "document", label: "Văn bản", Icon: FileText }] as const).map(({ value, label, Icon }) => (
          <button key={value} type="button" aria-pressed={pane === value} className={segment(pane === value)} onClick={() => setPane(value)}>
            <Icon aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div className="hidden flex-wrap items-center gap-3 lg:flex">
        <span className="text-ui-meta text-muted-foreground">Chế độ xem</span>
        <div role="group" aria-label="Bố cục đối chiếu" className={group}>
          {([{ value: "split", label: "Đối chiếu hai bên", Icon: Columns2 }, { value: "findings", label: "Mở rộng kết quả", Icon: ListChecks }, { value: "document", label: "Mở rộng văn bản", Icon: FileText }] as const).map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={viewMode === value}
              className={segment(viewMode === value)}
              onClick={() => {
                setViewMode(value);
                if (value !== "split") setPane(value);
              }}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
