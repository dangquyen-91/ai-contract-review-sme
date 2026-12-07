import { ClipboardCheck, Files, Inbox } from "lucide-react";
import { StatCard, StatGrid, type StatTone } from "@/components/ui/stat-card";

export function VerificationOverviewMetrics({
  assigned,
  waiting,
  assignedPending = false,
  waitingPending = false,
}: {
  assigned?: number;
  waiting?: number;
  assignedPending?: boolean;
  waitingPending?: boolean;
}) {
  const items = [
    {
      label: "Yêu cầu đang theo dõi",
      value:
        assigned !== undefined && waiting !== undefined
          ? assigned + waiting
          : undefined,
      pending: assignedPending || waitingPending,
      href: "/expert-verification",
      icon: Files,
      tone: "blue" as StatTone,
    },
    {
      label: "Tôi đang xử lý",
      value: assigned,
      pending: assignedPending,
      href: "/expert-verification?status=in_progress",
      icon: ClipboardCheck,
      tone: "emerald" as StatTone,
    },
    {
      label: "Chờ tiếp nhận",
      value: waiting,
      pending: waitingPending,
      href: "/expert-verification?status=requested",
      icon: Inbox,
      tone: "amber" as StatTone,
    },
  ];
  return (
    <StatGrid label="Tình trạng công việc xác minh">
      {items.map(({ label, value, pending, href, icon, tone }) => (
        <StatCard
          key={href}
          href={href}
          label={label}
          icon={icon}
          tone={tone}
          pending={pending && value === undefined}
          value={value === undefined ? "—" : value.toLocaleString("vi-VN")}
          hint={
            !pending && value === undefined
              ? "Chưa tải đủ dữ liệu"
              : "Theo danh sách đã tải"
          }
        />
      ))}
    </StatGrid>
  );
}
