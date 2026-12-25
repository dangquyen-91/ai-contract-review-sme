import type { Metadata } from "next";
import { ExpertScheduleWorkspace } from "@/components/expert-verification/expert-schedule";

export const metadata: Metadata = {
  title: "Lịch hẹn | LawScan",
  robots: { index: false, follow: false },
};

export default function ExpertSchedulePage() {
  return <ExpertScheduleWorkspace />;
}
