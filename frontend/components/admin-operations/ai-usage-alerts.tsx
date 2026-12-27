"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { useAiUsage } from "@/hooks/admin/use-ai-usage";
import { aiUsageAlerts, type AiAlert } from "@/lib/admin/ai-usage-labels";

const toneClass = {
  warning: "border-amber-300 bg-amber-50 text-amber-900",
  danger: "border-red-200 bg-red-50 text-red-800",
} as const;

export function AiAlertList({ alerts, href }: { alerts: AiAlert[]; href?: string }) {
  if (!alerts.length) return null;
  return (
    <ul aria-label="Cảnh báo AI" className="m-0 grid list-none gap-2 p-0">
      {alerts.map((alert) => (
        <li key={alert.title} className={`flex gap-3 rounded-xl border p-4 text-sm ${toneClass[alert.tone]}`}>
          <AlertTriangle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 wrap-anywhere">
            <p className="font-semibold">{alert.title}</p>
            <p className="mt-0.5">{alert.detail}{href && <> <Link href={href} className="font-semibold underline underline-offset-2">Xem chi tiết</Link></>}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** On the Administrator's overview: silent unless the AI key or budget needs attention. */
export function AiUsageAlerts() {
  const { data } = useAiUsage();
  const alerts = data ? aiUsageAlerts(data) : [];
  return alerts.length ? <div className="mb-6"><AiAlertList alerts={alerts} href="/admin/ai-jobs" /></div> : null;
}
