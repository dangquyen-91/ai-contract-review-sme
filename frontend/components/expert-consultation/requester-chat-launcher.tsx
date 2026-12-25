"use client";

import { useProfile } from "@/hooks/profile/use-profile";
import { ExpertChatLauncher } from "./expert-chat-launcher";
import { ExpertMeetingLauncher } from "./expert-meeting-launcher";
import type { ExpertVerification } from "@/types/expert-verification";

/** The actions only the sender of the request has: chat with the expert and meet online. */
export function RequesterChatLauncher({ verification, title }: { verification: ExpertVerification; title: string }) {
  const profile = useProfile();
  const requesterId = typeof verification.requestedBy === "object" ? verification.requestedBy._id : verification.requestedBy;
  if (!profile.data || profile.data.user.id !== requesterId) return null;
  const conversation = { reviewId: verification.reviewId, attempt: verification.attempt, title, participant: "requester" } as const;
  const key = `${verification.reviewId}:${verification.attempt}`;
  return (
    <>
      <ExpertChatLauncher key={`chat:${key}`} {...conversation} closed={verification.status === "approved" || verification.status === "returned"} />
      <ExpertMeetingLauncher key={`meeting:${key}`} {...conversation} />
    </>
  );
}
