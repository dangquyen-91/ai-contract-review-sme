"use client";

import { useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { contractTypeLabels } from "@/config/contract-display";
import type { VerificationQueueList } from "@/hooks/expert-verification/use-verification-queue-list";

export function VerificationQueueFilters({
  controller,
}: {
  controller: VerificationQueueList;
}) {
  const { filter, setFilter, reset } = controller;
  const [search, setSearch] = useState(filter.queueSearch);
  const hasFilters = Boolean(search || filter.queueSearch || filter.queueType || filter.queueSort !== "oldest");
  return (
    <div className="space-y-3 border-b border-border px-5 py-4 sm:px-6">
      <form
        role="search"
        aria-label="Tìm và lọc yêu cầu xác minh"
        className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(200px,1.5fr)_minmax(160px,1fr)_minmax(150px,0.85fr)_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          void setFilter({ queueSearch: search.trim() });
        }}
      >
        <label className="min-w-0 space-y-2 text-ui-caption font-medium text-muted-foreground">
          <span>Tìm hợp đồng</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={search}
              maxLength={100}
              placeholder="Nhập tên hợp đồng…"
              className="h-11 border-input bg-card pl-10 text-sm text-foreground focus-visible:border-ring focus-visible:ring-ring/30"
              onChange={(event) => setSearch(event.target.value)}
            />
          </span>
        </label>
        <label className="min-w-0 space-y-2 text-ui-caption font-medium text-muted-foreground">
          <span>Loại hợp đồng</span>
          <NativeSelect
            aria-label="Loại hợp đồng trong hàng đợi"
            value={filter.queueType}
            onChange={(event) => {
              void setFilter({ queueType: event.target.value });
            }}
            className="w-full text-foreground [color-scheme:light]"
          >
            <option value="">Tất cả loại</option>
            {Object.entries(contractTypeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="min-w-0 space-y-2 text-ui-caption font-medium text-muted-foreground">
          <span>Thứ tự gửi</span>
          <NativeSelect
            aria-label="Thứ tự gửi"
            value={filter.queueSort}
            onChange={(event) => {
              void setFilter({
                queueSort: event.target.value as "oldest" | "newest",
              });
            }}
            className="w-full text-foreground [color-scheme:light]"
          >
            <option value="oldest">Cũ nhất trước</option>
            <option value="newest">Mới nhất trước</option>
          </NativeSelect>
        </label>
        <Button type="submit" className="h-11">
          <Search className="size-4" aria-hidden="true" />
          Tìm kiếm
        </Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 flex items-start gap-2 text-ui-caption leading-5 text-muted-foreground">
          <SlidersHorizontal className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          Tìm kiếm và bộ lọc áp dụng trên danh sách đã tải của nhóm đang chọn.
        </p>
        {hasFilters && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-1 text-ui-caption"
            onClick={() => {
              setSearch("");
              reset();
            }}
          >
            <X className="size-3.5" aria-hidden="true" />
            Xóa bộ lọc
          </Button>
        )}
      </div>
    </div>
  );
}
