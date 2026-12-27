import { AiUsageAlerts } from "@/components/admin-operations/ai-usage-alerts";
import { RoleInsights } from "./role-insights";

export function SystemOverview() {
  return (
    <>
      <AiUsageAlerts />
      <RoleInsights role="administrator" heading />
    </>
  );
}
