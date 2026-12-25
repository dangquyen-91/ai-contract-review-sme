"use client";

import { useState } from "react";
import { Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useExpertMeeting } from "@/hooks/expert-consultation/use-expert-meeting";
import { useFreeSlots } from "@/hooks/expert-consultation/use-expert-schedule";
import { closedMeetingText, formatMeetingTime, meetingError } from "@/lib/expert-consultation/meeting";
import { MeetingRoomLink } from "./meeting-room-link";
import type { ChatParticipant } from "@/types/expert-consultation";
import type { MeetingAction, MeetingFinding, MeetingPermissions } from "@/types/expert-meeting";
import {
  AcceptForm, BookingForm, ConfirmForm, CounterForm, LinkForm, MinutesForm, NoShowForm, ReasonForm, ReproposeForm,
} from "./expert-meeting-forms";

/** Forms that open on demand, with the permission each one needs. */
const FORMS = {
  book: "canBook", decline: "canConfirm", counter: "canConfirm", repropose: "canAnswer", cancel: "canCancel", link: "canChangeLink", minutes: "canRecord", no_show: "canMarkNoShow",
} as const satisfies Record<string, keyof MeetingPermissions>;
type Mode = keyof typeof FORMS;

/** Content of the meeting dialog: book, confirm, join and record the online meeting of this attempt. */
export function ExpertMeetingPanel({ reviewId, attempt, participant, findings = [] }: {
  reviewId: string; attempt: number; participant: ChatParticipant; findings?: MeetingFinding[];
}) {
  const { query, book, update } = useExpertMeeting(reviewId, attempt, participant, true);
  const choosing = participant === "requester" && Boolean(query.data?.permissions.canBook || query.data?.permissions.canAnswer);
  const freeSlots = useFreeSlots(reviewId, attempt, choosing);
  const [opened, setOpened] = useState<{ mode: Mode; state: string } | null>(null);
  if (query.isPending) return <p role="status" className="m-0 text-ui-meta text-slate-600">Đang tải lịch gặp…</p>;
  if (!query.data) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-ui-meta text-slate-700">
        <span>Chưa tải được lịch gặp online.</span>
        <Button variant="outline" size="sm" loading={query.isFetching} onClick={() => { void query.refetch(); }}>Thử lại</Button>
      </div>
    );
  }
  const { meeting, permissions } = query.data;

  // An open form belongs to the state it was opened in: a change by the other side, or time running out, closes it.
  const state = `${meeting?.id ?? "none"}:${meeting?.status ?? "none"}:${meeting?.slots.join() ?? ""}`;
  const mode = opened?.state === state && permissions[FORMS[opened.mode]] ? opened.mode : null;
  const open = (next: Mode) => { book.reset(); update.reset(); setOpened({ mode: next, state }); };
  const close = () => { book.reset(); update.reset(); setOpened(null); };
  const saving = book.isPending || update.isPending;
  const error = meetingError(book.error ?? update.error);
  const form = { saving, error, onCancel: close };
  const send = (input: MeetingAction) => {
    if (meeting && !saving) update.mutate({ meetingId: meeting.id, ...input }, { onSuccess: () => setOpened(null) });
  };
  const status = meeting?.status;
  const active = status === "proposed" || status === "countered" || status === "confirmed" || status === "held";

  // Without the schedule the requester can still offer times of their own.
  const free = freeSlots.data ?? (freeSlots.isError ? { hasSchedule: false, slots: [] } : null);
  const loadingTimes = <p role="status" className="m-0 text-ui-meta text-slate-600">Đang tải giờ hẹn của chuyên gia…</p>;

  return (
    <section aria-label="Lịch gặp online" className="grid grid-cols-1 gap-3 text-ui text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="m-0 min-w-0 leading-6">
            {!meeting || mode === "book" ? (permissions.canBook ? "Gặp chuyên gia qua Google Meet khi cần giải thích kỹ hơn." : "Hiện chưa thể đặt lịch gặp cho yêu cầu này.")
              : status === "proposed" ? (participant === "expert" ? (meeting.fromSchedule ? "Người gửi đã chọn một khung giờ bạn nhận hẹn." : "Người gửi muốn gặp bạn qua Google Meet.") : meeting.fromSchedule ? "Đang chờ chuyên gia xác nhận." : "Đang chờ chuyên gia chọn giờ.")
              : status === "countered" ? (participant === "expert" ? "Bạn đã đề xuất khung giờ khác. Đang chờ người gửi chọn." : "Chuyên gia không gặp được giờ bạn chọn và đề xuất khung giờ khác.")
              : status === "confirmed" && meeting.startsAt ? <>Đã xác nhận: <strong>{formatMeetingTime(meeting.startsAt)}</strong></>
              : status === "held" && meeting.startsAt ? <>Đã gặp: {formatMeetingTime(meeting.startsAt)}</>
              : closedMeetingText(meeting, participant)}
        </p>
        {permissions.canBook && meeting && mode !== "book" && <Button size="sm" variant="outline" onClick={() => open("book")}>Đặt lịch khác</Button>}
        {status === "confirmed" && meeting?.link && permissions.canJoin && (
          <Button asChild size="sm"><a href={meeting.link} target="_blank" rel="noopener noreferrer"><Video aria-hidden="true" />Tham gia</a></Button>
        )}
      </div>

      {meeting && !active && mode !== "book" && meeting.closeReason && <p className="m-0 whitespace-pre-wrap text-ui-meta leading-5 [overflow-wrap:anywhere]">Lý do: {meeting.closeReason}</p>}
      {meeting && active && <p className="m-0 whitespace-pre-wrap text-ui-meta leading-5 [overflow-wrap:anywhere]"><span className="font-medium">Nội dung cần trao đổi:</span> {meeting.question}</p>}

      {meeting && ((status === "proposed" && participant === "requester") || (status === "countered" && participant === "expert")) && (
        <div className="text-ui-meta leading-5">
          <p className="m-0 font-medium">{meeting.fromSchedule ? "Khung giờ bạn đã chọn:" : "Khung giờ bạn đã đề xuất:"}</p>
          <ul className="m-0 list-disc space-y-0.5 pl-5">
            {meeting.slots.map((slot) => <li key={slot}>{formatMeetingTime(slot)}</li>)}
          </ul>
        </div>
      )}
      {meeting?.link && mode !== "link" && <MeetingRoomLink key={meeting.link} link={meeting.link} />}
      {status === "confirmed" && mode === null && (
        <p className="m-0 text-ui-caption leading-5 text-slate-600">
          {!permissions.canJoin && "Nút Tham gia sẽ hiện trước giờ hẹn 15 phút. "}
          Khi chia sẻ màn hình, thông tin đã che trong hợp đồng có thể bị lộ.
        </p>
      )}
      {status === "held" && mode !== "minutes" && meeting?.minutes && (
        <div className="grid grid-cols-1 gap-1.5 text-ui-meta leading-5">
          <p className="m-0 whitespace-pre-wrap [overflow-wrap:anywhere]"><span className="font-medium">Biên bản:</span> {meeting.minutes}</p>
          {meeting.findings.length > 0 && (
            <ul aria-label="Vấn đề đã trao đổi" className="m-0 list-disc space-y-0.5 pl-5">
              {meeting.findings.map((finding) => <li key={finding.id}>{finding.title}</li>)}
            </ul>
          )}
        </div>
      )}

      {/* While answering the expert's times, "Hủy lịch" sits with the other answers. */}
      {mode === null && active && !permissions.canAnswer && (permissions.canRecord || permissions.canChangeLink || permissions.canMarkNoShow || permissions.canCancel) && (
        <div className="flex flex-wrap gap-2">
          {permissions.canRecord && <Button size="sm" variant="outline" onClick={() => open("minutes")}>{status === "held" ? "Sửa biên bản" : "Ghi biên bản"}</Button>}
          {permissions.canChangeLink && <Button size="sm" variant="ghost" onClick={() => open("link")}>Đổi link phòng</Button>}
          {permissions.canMarkNoShow && <Button size="sm" variant="ghost" onClick={() => open("no_show")}>Người gửi vắng mặt</Button>}
          {permissions.canCancel && <Button size="sm" variant="ghost" onClick={() => open("cancel")}>Hủy lịch</Button>}
        </div>
      )}

      {permissions.canBook && (!meeting || mode === "book") && (!free ? loadingTimes : <BookingForm {...form} free={free} onCancel={meeting ? close : undefined} onSubmit={(input) => { if (!saving) book.mutate(input, { onSuccess: () => setOpened(null) }); }} />)}
      {/* Kept mounted behind the other forms, so a pasted link is not lost when going back. */}
      {meeting && permissions.canConfirm && (
        <div hidden={mode !== null}>
          <ConfirmForm key={state} meeting={meeting} saving={saving} error={mode ? "" : error} onSubmit={send} onCancel={() => open("decline")} onOtherTimes={() => open("counter")} />
        </div>
      )}
      {meeting && permissions.canAnswer && mode === null && (
        <AcceptForm key={state} meeting={meeting} saving={saving} error={error} onSubmit={send} onCancel={() => open("cancel")} onOtherTimes={() => open("repropose")} />
      )}
      {mode === "counter" && <CounterForm {...form} onSubmit={send} />}
      {mode === "repropose" && (free ? <ReproposeForm {...form} free={free} onSubmit={send} /> : loadingTimes)}
      {(mode === "decline" || mode === "cancel") && <ReasonForm {...form} mode={mode} required={participant === "expert"} onSubmit={send} />}
      {mode === "link" && <LinkForm {...form} onSubmit={send} />}
      {meeting && mode === "minutes" && <MinutesForm {...form} meeting={meeting} findings={findings} onSubmit={send} />}
      {mode === "no_show" && <NoShowForm {...form} onSubmit={send} />}
    </section>
  );
}
