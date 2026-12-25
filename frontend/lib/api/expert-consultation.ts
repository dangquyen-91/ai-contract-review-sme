import { apiRequest } from "@/lib/api/client";
import type { BookExpertMeeting, ExpertMeetingState, UpdateExpertMeeting } from "@/types/expert-meeting";
import type { ExpertSchedule, FreeSlots, OwnSchedule } from "@/types/expert-schedule";
import type { ExpertChatPage, ExpertChatQuery, ExpertChatMessage, ExpertChatTicket, SendExpertMessage } from "@/types/expert-consultation";

export const expertConsultationApi = {
  messages(reviewId: string, params: ExpertChatQuery, signal?: AbortSignal) {
    return apiRequest<ExpertChatPage>({
      url: `/reviews/${reviewId}/verification/messages`, params, signal,
    });
  },
  send(reviewId: string, input: SendExpertMessage) {
    return apiRequest<{ message: ExpertChatMessage; replayed: boolean }>({
      url: `/reviews/${reviewId}/verification/messages`, method: "POST", data: input,
    });
  },
  ticket(reviewId: string, attempt: number) {
    return apiRequest<ExpertChatTicket>({
      url: `/reviews/${reviewId}/verification/chat-ticket`, method: "POST", data: { attempt },
    });
  },
  meeting(reviewId: string, attempt: number, signal?: AbortSignal) {
    return apiRequest<ExpertMeetingState>({
      url: `/reviews/${reviewId}/verification/meeting`, params: { attempt }, signal,
    });
  },
  bookMeeting(reviewId: string, input: BookExpertMeeting & { attempt: number }) {
    return apiRequest<ExpertMeetingState>({
      url: `/reviews/${reviewId}/verification/meeting`, method: "POST", data: input,
    });
  },
  updateMeeting(reviewId: string, input: UpdateExpertMeeting) {
    return apiRequest<ExpertMeetingState>({
      url: `/reviews/${reviewId}/verification/meeting`, method: "PATCH", data: input,
    });
  },
  /** Requester: times the expert is free. */
  freeSlots: (reviewId: string, attempt: number, signal?: AbortSignal) =>
    apiRequest<FreeSlots>({ url: `/reviews/${reviewId}/verification/meeting/slots`, params: { attempt }, signal }),
  /** Expert: own schedule. */
  schedule: (signal?: AbortSignal) => apiRequest<OwnSchedule>({ url: "/expert-schedule/mine", signal }),
  saveSchedule: (input: ExpertSchedule) => apiRequest<OwnSchedule>({ url: "/expert-schedule/mine", method: "PUT", data: input }),
};
