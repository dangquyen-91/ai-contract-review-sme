import { Library, Scale, Files, ListTree } from "lucide-react";
import { StatCard, StatGrid, type StatTone } from "@/components/ui/stat-card";

const metrics: { label: string; icon: typeof Library; tone: StatTone }[] = [
  { label: "Tổng nguồn", icon: Library, tone: "blue" },
  { label: "Văn bản pháp luật", icon: Scale, tone: "emerald" },
  { label: "Mẫu hợp đồng", icon: Files, tone: "violet" },
  { label: "Đoạn tham chiếu", icon: ListTree, tone: "amber" },
];

export function LegalSourceMetrics({ counts, pending }: { counts: number[] | null; pending: boolean }) {
  return (
    <StatGrid label="Thống kê kho pháp lý" busy={pending} className="py-5 sm:py-6">
      {metrics.map(({ label, icon, tone }, index) => (
        <StatCard
          key={label}
          label={label}
          icon={icon}
          tone={tone}
          pending={pending}
          value={counts ? counts[index].toLocaleString("vi-VN") : "—"}
        />
      ))}
    </StatGrid>
  );
}
