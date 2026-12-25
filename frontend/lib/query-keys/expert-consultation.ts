import type { ChatParticipant } from "@/types/expert-consultation";

export const expertConsultationKeys = {
  messages: (reviewId: string, attempt: number, participant: ChatParticipant) =>
    ["expert-consultation", reviewId, attempt, participant] as const,
  meeting: (reviewId: string, attempt: number, participant: ChatParticipant) =>
    ["expert-meeting", reviewId, attempt, participant] as const,
  /** Under the requester's meeting, so it reloads whenever that does. */
  freeSlots: (reviewId: string, attempt: number) =>
    ["expert-meeting", reviewId, attempt, "requester", "free-slots"] as const,
  schedule: () => ["expert-schedule"] as const,
};
