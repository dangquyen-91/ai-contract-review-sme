"use client";

import { useState } from "react";
import { Coins, Gauge, KeyRound, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { useAiUsage, useCheckAiKey, useSetAiBudget } from "@/hooks/admin/use-ai-usage";
import { aiFeatureLabels, aiKeyStates, aiUsageAlerts, parseBudget, percentText, tokenText, vndText } from "@/lib/admin/ai-usage-labels";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { AiUsageReport } from "@/types/admin-operations";
import { AiAlertList } from "./ai-usage-alerts";

const barTone = { none: "bg-slate-300", ok: "bg-emerald-500", warning: "bg-amber-500", exceeded: "bg-red-500" } as const;

/** The state of the Gemini key, tokens spent this month and their estimated cost against the budget. */
export function AiUsagePanel() {
  const report = useAiUsage();
  if (report.data) return <Usage report={report.data} />;
  if (report.isError)
    return (
      <div role="alert" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {report.error.message}
        <Button variant="outline" size="sm" onClick={() => void report.refetch()}>Thử lại</Button>
      </div>
    );
  return <p role="status" className="mb-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">Đang tải chi phí AI…</p>;
}

function Usage({ report }: { report: AiUsageReport }) {
  const [editing, setEditing] = useState(false);
  const { key, budget, today, thisMonth } = report;
  const check = useCheckAiKey();
  const month = `${report.month.slice(5)}/${report.month.slice(0, 4)}`;
  const tokens = (total: { inputTokens: number; outputTokens: number }) => `${tokenText(total.inputTokens)} token vào · ${tokenText(total.outputTokens)} token ra`;
  const checkKey = () =>
    check.mutate(undefined, {
      onSuccess: ({ accepted }) =>
        accepted ? toast.success("Google chấp nhận khóa này.") : toast.error("Google từ chối khóa này. Hãy thay khóa trên máy chủ."),
      onError: (error) => toast.error(error.message),
    });

  return (
    <section aria-labelledby="ai-cost" className="mb-6 grid gap-4">
      <div>
        <h2 id="ai-cost" className="text-lg font-semibold text-slate-900">Khóa Gemini và chi phí</h2>
        <p className="mt-1 text-sm text-slate-500">
          LawScan tự đếm token và ước tính theo giá trả phí của Google, 1 USD = {tokenText(report.usdVndRate)} ₫. Số dư thật xem trong Google AI Studio.
        </p>
      </div>
      <AiAlertList alerts={aiUsageAlerts(report)} />
      <StatGrid label="Chi phí AI ước tính">
        <StatCard icon={Coins} tone="blue" label="Hôm nay" value={vndText(today.costVnd)} hint={tokens(today)} />
        <StatCard icon={Coins} tone="emerald" label={`Tháng ${month}`} value={vndText(thisMonth.costVnd)} hint={tokens(thisMonth)} />
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="ai-key" className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="ai-key" className="flex items-center gap-2 font-semibold text-slate-900"><KeyRound size={16} aria-hidden="true" />Khóa API</h3>
            <Button variant="outline" size="sm" loading={check.isPending} disabled={!key.configured} onClick={checkKey}>Kiểm tra khóa</Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {key.last4 && <code className="rounded bg-slate-100 px-2 py-1">••••{key.last4}</code>}
            {key.state ? <Badge variant={aiKeyStates[key.state].tone}>{aiKeyStates[key.state].label}</Badge> : <Badge variant="neutral">{key.configured ? "Chưa có lượt gọi nào" : "Chưa cấu hình"}</Badge>}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Mô hình {report.model}{key.seenAt ? ` · Cập nhật ${formatVietnamDateTime(key.seenAt)}` : ""}
          </p>
          {key.message && <p className="mt-1 wrap-anywhere text-xs text-slate-500">Google trả lời: {key.message}</p>}
        </section>
        <section aria-labelledby="ai-budget" className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="ai-budget" className="flex items-center gap-2 font-semibold text-slate-900"><Gauge size={16} aria-hidden="true" />Ngân sách tháng</h3>
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil aria-hidden="true" />{budget.amountVnd ? "Sửa ngân sách" : "Đặt ngân sách"}</Button>
          </div>
          {budget.amountVnd ? (
            <>
              <p className="mt-3 text-slate-700">
                Đã dùng <strong className="tabular-nums">{vndText(thisMonth.costVnd)}</strong> / {vndText(budget.amountVnd)} ({percentText(budget.usedPercent)})
              </p>
              <div
                role="progressbar"
                aria-label="Ngân sách AI đã dùng"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.round(budget.usedPercent ?? 0))}
                className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
              >
                <div className={`h-full rounded-full ${barTone[budget.level]}`} style={{ width: `${Math.min(100, budget.usedPercent ?? 0)}%` }} />
              </div>
              <p className="mt-2 text-xs text-slate-500">Cảnh báo khi dùng tới 80% và 100%. AI không tự dừng khi vượt ngân sách.</p>
            </>
          ) : (
            <p className="mt-3 text-slate-500">Chưa đặt ngân sách, nên hệ thống chưa cảnh báo chi phí.</p>
          )}
        </section>
      </div>
      <section aria-labelledby="ai-features" className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
        <h3 id="ai-features" className="text-sm font-semibold text-slate-900">Chi phí theo tính năng, tháng {month}</h3>
        <table className="mt-3 w-full min-w-150 text-sm">
          <thead>
            <tr className="text-xs text-slate-500">
              {["Tính năng", "Lần gọi AI", "Token vào", "Token ra", "Chi phí", "Lượt đã bán", "Chi phí mỗi lượt"].map((label, index) => (
                <th key={label} scope="col" className={`pb-2 font-medium ${index ? "text-right" : "text-left"}`}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.features.map((row) => (
              <tr key={row.feature} className="border-t border-slate-100 tabular-nums">
                <th scope="row" className="py-2 text-left font-normal text-slate-700">{aiFeatureLabels[row.feature]}</th>
                <td className="py-2 text-right">{tokenText(row.calls)}</td>
                <td className="py-2 text-right">{tokenText(row.inputTokens)}</td>
                <td className="py-2 text-right">{tokenText(row.outputTokens)}</td>
                <td className="py-2 text-right font-medium">{vndText(row.costVnd)}</td>
                <td className="py-2 text-right">{row.units === null ? "—" : tokenText(row.units)}</td>
                <td className="py-2 text-right font-medium">{row.costPerUnitVnd === null ? "—" : vndText(row.costPerUnitVnd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">
          {report.since ? `Bắt đầu đếm trong tháng từ ${formatVietnamDateTime(report.since)}. ` : "Chưa ghi nhận lượt gọi AI nào trong tháng. "}
          Chi phí mỗi lượt gồm cả các lần gọi thất bại; token của kho luật là số ước tính.
        </p>
      </section>
      {editing && <BudgetDialog amount={budget.amountVnd} onClose={() => setEditing(false)} />}
    </section>
  );
}

function BudgetDialog({ amount, onClose }: { amount: number | null; onClose: () => void }) {
  const [text, setText] = useState(amount ? tokenText(amount) : "");
  const [invalid, setInvalid] = useState(false);
  const save = useSetAiBudget();
  const error = invalid ? "Nhập số tiền từ 1.000 đến 1.000.000.000 ₫, hoặc để trống để tắt cảnh báo." : save.error?.message;
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent busy={save.isPending} className="sm:max-w-md">
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const value = parseBudget(text);
            setInvalid(value === undefined);
            if (value === undefined) return;
            save.mutate(value, { onSuccess: () => { toast.success(value ? "Đã lưu ngân sách AI." : "Đã tắt ngân sách AI."); onClose(); } });
          }}
        >
          <DialogTitle>Ngân sách AI mỗi tháng</DialogTitle>
          <DialogDescription>Hệ thống cảnh báo khi chi phí ước tính tới 80% và 100% số này. Để trống để tắt cảnh báo.</DialogDescription>
          <div className="grid gap-2">
            <label htmlFor="ai-budget-amount" className="text-sm font-medium">Số tiền (₫)</label>
            <Input id="ai-budget-amount" inputMode="numeric" placeholder="Ví dụ: 500.000" value={text} disabled={save.isPending} aria-invalid={Boolean(error)} aria-describedby={error ? "ai-budget-error" : undefined} onChange={(event) => { setText(event.target.value); setInvalid(false); }} />
            {error && <p id="ai-budget-error" role="alert" className="text-sm text-red-600">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Hủy</Button>
            <Button type="submit" loading={save.isPending}>Lưu</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
