"use client";

import { useEffect, useRef } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { verificationFindingId, type VerificationController } from "@/hooks/expert-verification/use-verification-controller";
import { adjacentFinding, verificationShortcut } from "@/lib/review/verification-summary";
import { cn } from "@/lib/utils";
import { VerificationFindingCard } from "./verification-finding-card";

export function VerificationFindingsPane({ controller }: { controller: VerificationController }) {
  const { workspace, pane, filter, setFilter, disabled, pendingCount, processed, openDialog, execute, locate, findingSelection, lastSaved, saved, showLastSaved } = controller;
  const list = useRef<HTMLDivElement>(null);
  const visible = workspace
    ? workspace.findings.filter((finding) => filter === "all" || (filter === "pending" ? !finding.verification : Boolean(finding.verification)))
    : [];
  const shortcutsOn = Boolean(workspace && !workspace.historical && pane === "findings" && !controller.dialog);

  useEffect(() => {
    if (!findingSelection || !list.current || pane !== "findings" || controller.dialog) return;
    const card = list.current.querySelector<HTMLElement>(`[data-finding-id="${CSS.escape(findingSelection.id)}"]`);
    if (!card) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (window.matchMedia("(min-width: 1024px)").matches) {
      list.current.scrollTo({ top: list.current.scrollTop + card.getBoundingClientRect().top - list.current.getBoundingClientRect().top - 12, behavior: reduced ? "instant" : "smooth" });
    } else card.scrollIntoView({ block: "center", behavior: reduced ? "instant" : "smooth" });
    card.focus({ preventScroll: true });
  }, [findingSelection, filter, pane, controller.dialog]);

  // J/K move between visible items; A/E/R decide on the selected one.
  useEffect(() => {
    if (!shortcutsOn) return;
    function onKey(event: KeyboardEvent) {
      const action = verificationShortcut(event, event.target as HTMLElement | null);
      if (!action) return;
      const current = visible.find((finding) => verificationFindingId(finding) === findingSelection?.id);
      if (action === "next" || action === "previous") {
        const target = adjacentFinding(visible, findingSelection?.id, action === "next" ? 1 : -1);
        if (!target) return;
        event.preventDefault();
        controller.selectFinding(target);
        return;
      }
      if (!current || disabled) return;
      const expertAdded = current.detectedBy === "expert";
      const verdict = current.verification?.verdict;
      if (action === "confirm" && !expertAdded && verdict !== "confirmed") {
        event.preventDefault();
        void execute({ kind: "decide", findingId: verificationFindingId(current), input: { verdict: "confirmed" } }).then((done) => {
          if (done) controller.nextPending();
        });
      } else if (action === "adjust") {
        event.preventDefault();
        openDialog({ mode: "edit", finding: current });
      } else if (action === "reject" && !expertAdded && verdict !== "rejected") {
        event.preventDefault();
        openDialog({ mode: "reject", finding: current });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!workspace) return null;
  const filters = [
    { key: "pending", label: "Chưa xử lý", count: pendingCount },
    { key: "processed", label: "Đã xử lý", count: processed },
    { key: "all", label: "Tất cả", count: workspace.findings.length },
  ] as const;
  return (
    <section aria-label="Các mục cần xác minh" className={`${pane === "findings" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card ${controller.viewMode === "document" ? "lg:hidden" : "lg:flex"}`}>
      <header className="shrink-0 space-y-3 border-b border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-ui-section font-semibold">Điểm cần kiểm tra</h2>
          {!workspace.historical && (
            <Button variant="outline" size="sm" disabled={disabled} onClick={() => openDialog({ mode: "add" })}>
              <Plus aria-hidden="true" />
              Bổ sung vấn đề
            </Button>
          )}
        </div>
        <div role="group" aria-label="Lọc kết quả xác minh" className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted p-[3px]">
          {filters.map((item) => {
            const selected = filter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setFilter(item.key)}
                className={cn(
                  "inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-ui-meta font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none",
                  selected ? "bg-card text-primary shadow-[0_1px_3px_rgba(20,33,61,0.1)]" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
                <span className={cn("text-ui-caption tabular-nums", selected ? "text-primary" : "text-muted-foreground/80")}>
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
        {lastSaved && (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-ui-meta text-emerald-950">
            <p className="m-0 break-words">{lastSaved.removed ? "Đã xóa và lưu lịch sử:" : "Đã lưu:"} {lastSaved.title}</p>
            {!lastSaved.removed && lastSaved.id && <Button variant="link" size="sm" className="h-auto p-0" onClick={showLastSaved}>Xem mục vừa lưu</Button>}
          </div>
        )}
      </header>
      <div ref={list} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-muted p-3">
        {!visible.length && (
          <p role="status" className="p-4 text-ui text-muted-foreground">
            {filter === "pending" && pendingCount === 0
              ? !controller.editable
                ? "Không còn mục chưa xử lý. Chọn Tất cả để xem kết quả."
                : "Không còn mục chưa xử lý. Kiểm tra lại kết quả trước khi hoàn tất; bạn vẫn có thể bổ sung vấn đề."
              : "Không có mục nào trong bộ lọc này."}
          </p>
        )}
        {visible.map((finding) => (
          <VerificationFindingCard
            key={verificationFindingId(finding)} finding={finding} editable={!disabled} readOnly={workspace.historical}
            savedAt={saved[verificationFindingId(finding)]} selected={findingSelection?.id === verificationFindingId(finding)}
            shortcuts={controller.editable}
            onSelect={() => controller.selectFinding(finding)}
            onConfirm={() => { controller.selectFinding(finding); void execute({ kind: "decide", findingId: verificationFindingId(finding), input: { verdict: "confirmed" } }); }}
            onEdit={() => { controller.selectFinding(finding); openDialog({ mode: "edit", finding }); }}
            onReject={() => { controller.selectFinding(finding); openDialog({ mode: "reject", finding }); }}
            onRemove={() => { controller.selectFinding(finding); openDialog({ mode: "remove", finding }); }}
            onLocate={() => locate(finding)}
          />
        ))}
      </div>
      {controller.editable && (
        <p className="m-0 hidden shrink-0 items-center gap-1.5 border-t border-border bg-card px-4 py-2 text-ui-caption text-muted-foreground lg:flex">
          <kbd className="rounded border border-b-2 border-border bg-card px-1.5 font-sans text-[11px] font-semibold">J</kbd>
          <kbd className="rounded border border-b-2 border-border bg-card px-1.5 font-sans text-[11px] font-semibold">K</kbd>
          chuyển mục ·
          <kbd className="rounded border border-b-2 border-border bg-card px-1.5 font-sans text-[11px] font-semibold">A</kbd>
          xác nhận và sang mục chưa xử lý tiếp theo
        </p>
      )}
    </section>
  );
}
