"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { expertConsultationApi } from "@/lib/api/expert-consultation";
import { expertConsultationKeys } from "@/lib/query-keys/expert-consultation";
import type { ChatParticipant } from "@/types/expert-consultation";
import type { BookExpertMeeting, MeetingAction } from "@/types/expert-meeting";

/** Also moves time-dependent actions, such as joining, along without a clock in the browser. */
const POLL_MS = 15_000;
/** While the meeting dialog is open. */
const POLL_OPEN_MS = 5_000;

/** The online meeting of one verification attempt. An open chat also reloads it on its WebSocket signal. */
export function useExpertMeeting(reviewId: string, attempt: number, participant: ChatParticipant, open = false) {
  const client = useQueryClient();
  const queryKey = expertConsultationKeys.meeting(reviewId, attempt, participant);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => expertConsultationApi.meeting(reviewId, attempt, signal),
    retry: false,
    refetchInterval: ({ state }) =>
      !state.error && ["requested", "in_progress"].includes(state.data?.status ?? "") ? (open ? POLL_OPEN_MS : POLL_MS) : false,
  });
  const options = {
    retry: false,
    // The other side may have changed the meeting first.
    onSettled: () => client.invalidateQueries({ queryKey }),
  } as const;
  const book = useMutation({
    ...options,
    mutationFn: (input: BookExpertMeeting) => expertConsultationApi.bookMeeting(reviewId, { attempt, ...input }),
    onSuccess: (state) => client.setQueryData(queryKey, state),
  });
  const update = useMutation({
    ...options,
    mutationFn: ({ meetingId, ...input }: MeetingAction & { meetingId: string }) =>
      expertConsultationApi.updateMeeting(reviewId, { attempt, meetingId, ...input }),
    onSuccess: (state) => client.setQueryData(queryKey, state),
  });
  return { query, book, update };
}
