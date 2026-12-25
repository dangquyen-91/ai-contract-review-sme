"use client";

import { useState } from "react";
import { CalendarClock, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useExpertMeeting } from "@/hooks/expert-consultation/use-expert-meeting";
import { endedByOther, meetingButtonLabel } from "@/lib/expert-consultation/meeting";
import type { ChatParticipant } from "@/types/expert-consultation";
import type { MeetingFinding } from "@/types/expert-meeting";
import { ExpertMeetingPanel } from "./expert-meeting-panel";

/** Button and dialog of the online meeting, beside the chat button. */
export function ExpertMeetingLauncher({ reviewId, attempt, title, participant, findings }: {
  reviewId: string; attempt: number; title: string; participant: ChatParticipant;
  /** Expert: findings the minutes can refer to. */
  findings?: MeetingFinding[];
}) {
  const [open, setOpen] = useState(false);
  const { data, isError } = useExpertMeeting(reviewId, attempt, participant).query;
  // Without data the dialog explains the failure and offers a retry.
  const label = data ? meetingButtonLabel(data, participant) : isError ? "Lịch gặp online" : "";
  if (!label && !open) return null;
  const { meeting, permissions } = data ?? {};
  return (
    <>
      {label && (
        <Button variant={permissions?.canConfirm || permissions?.canAnswer ? "default" : "outline"} size="sm" className={endedByOther(meeting, participant) ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 hover:text-amber-900" : undefined} onClick={() => setOpen(true)}>
          <CalendarClock aria-hidden="true" />{label}
        </Button>
      )}
      {permissions?.canJoin && meeting?.link && (
        <Button asChild size="sm"><a href={meeting.link} target="_blank" rel="noopener noreferrer"><Video aria-hidden="true" />Tham gia</a></Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] flex-col gap-0 overflow-hidden border-slate-200 bg-white p-0 text-slate-900 [color-scheme:light] sm:max-w-[560px]">
          <DialogHeader className="flex shrink-0 flex-row items-center gap-3 border-b border-slate-200 px-4 py-4 pr-12 text-left sm:px-6">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700"><CalendarClock aria-hidden="true" className="size-5" /></span>
            <div className="min-w-0">
              <DialogTitle className="text-base font-semibold">Lịch gặp online</DialogTitle>
              <DialogDescription className="mt-0.5 truncate text-slate-600" title={title}>{title}</DialogDescription>
            </div>
          </DialogHeader>
          <div className="min-h-0 overflow-y-auto p-4 sm:px-6">
            <ExpertMeetingPanel reviewId={reviewId} attempt={attempt} participant={participant} findings={findings} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
