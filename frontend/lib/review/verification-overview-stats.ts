import type { VerificationQueueItem } from "@/types/verification-workspace";

const HOUR = 60 * 60 * 1000;
export const OVERDUE_AFTER_MS = 24 * HOUR;

export type WaitBucketKey = "lt1h" | "h1to6" | "h6to24" | "gt24h";
export type WaitBucket = { key: WaitBucketKey; label: string; value: number };

const waitBuckets: { key: WaitBucketKey; label: string; below: number }[] = [
  { key: "lt1h", label: "Dưới 1 giờ", below: HOUR },
  { key: "h1to6", label: "1–6 giờ", below: 6 * HOUR },
  { key: "h6to24", label: "6–24 giờ", below: OVERDUE_AFTER_MS },
  { key: "gt24h", label: "Trên 24 giờ", below: Infinity },
];

/** Time an item has waited since it was sent, or null without a valid date. */
export function waitingTime(item: Pick<VerificationQueueItem, "requestedAt">, now: number) {
  const sent = Date.parse(item.requestedAt);
  return Number.isFinite(sent) ? Math.max(0, now - sent) : null;
}

/** Waiting requests grouped by how long they have waited, always in the same four groups. */
export function waitingTimeBuckets(items: VerificationQueueItem[], now: number): WaitBucket[] {
  const counts = new Map<WaitBucketKey, number>();
  for (const item of items) {
    const waited = waitingTime(item, now);
    if (waited === null) continue;
    const bucket = waitBuckets.find((entry) => waited < entry.below)!;
    counts.set(bucket.key, (counts.get(bucket.key) ?? 0) + 1);
  }
  return waitBuckets.map(({ key, label }) => ({ key, label, value: counts.get(key) ?? 0 }));
}

/** Waiting requests older than 24 hours, oldest first. */
export function overdueRequests(items: VerificationQueueItem[], now: number) {
  return items
    .map((item) => ({ item, waited: waitingTime(item, now) }))
    .filter((entry): entry is { item: VerificationQueueItem; waited: number } =>
      entry.waited !== null && entry.waited >= OVERDUE_AFTER_MS)
    .sort((left, right) => right.waited - left.waited)
    .map((entry) => entry.item);
}

/** Requests per contract type, largest first; unknown types share one last row. */
export function contractTypeBreakdown(
  items: VerificationQueueItem[],
  labels: Record<string, string>,
) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const type = item.contractId?.type;
    const key = type && labels[type] ? type : "other";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, value]) => ({
      key,
      label: key === "other" ? "Chưa xác định loại" : labels[key],
      value,
    }))
    .sort(
      (left, right) =>
        Number(left.key === "other") - Number(right.key === "other") ||
        right.value - left.value ||
        left.label.localeCompare(right.label, "vi"),
    );
}

/** Share of finished verifications that were approved, or null when none finished. */
export function approvalRate(approved: number | null | undefined, returned: number | null | undefined) {
  const done = (approved ?? 0) + (returned ?? 0);
  return done ? (approved ?? 0) / done : null;
}

/** Short Vietnamese wait label: "40 phút", "5 giờ", "1 ngày 3 giờ". */
export function formatWaitingTime(ms: number) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} ngày ${rest} giờ` : `${days} ngày`;
}

/** Badge tone for a wait: over 24 hours is urgent, over 4 hours needs attention. */
export function waitingTone(ms: number): "danger" | "warning" | "neutral" {
  if (ms >= OVERDUE_AFTER_MS) return "danger";
  if (ms >= 4 * HOUR) return "warning";
  return "neutral";
}
