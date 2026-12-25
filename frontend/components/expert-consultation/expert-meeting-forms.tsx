"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { ExternalLink, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  MAX_DAYS_AHEAD, MAX_SLOTS, MEETING_TEXT_MAX, MIN_SLOTS, formatMeetingTime, isMeetLink, slotTimes, slotToIso,
  slotsProblem, textProblem, vietnamDate, type SlotInput,
} from "@/lib/expert-consultation/meeting";
import { formatDay, slotsByDay } from "@/lib/expert-consultation/schedule";
import type { FreeSlots } from "@/types/expert-schedule";
import type { BookExpertMeeting, ExpertMeeting, MeetingAction, MeetingFinding } from "@/types/expert-meeting";

const textareaClass =
  "block max-h-40 min-h-16 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2 text-ui leading-6 text-slate-900 outline-none placeholder:text-slate-500 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-200";
const TAKEN = "Giờ này không còn trống. Vui lòng chọn giờ khác.";
const LINK_HELP = "Link phòng phải có dạng https://meet.google.com/abc-defg-hij.";

type FormState = { saving: boolean; error?: string; onCancel?: () => void };

/** Shared form frame: shows a problem on submit, until the next change, and never sends an invalid form. */
function MeetingForm({ label, submitLabel, cancelLabel = "Hủy", extra, notice, problem, saving, error, onCancel, onSubmit, children }: FormState & {
  label: string;
  submitLabel: string;
  cancelLabel?: string;
  /** Another way to answer, between the cancel and submit buttons. */
  extra?: ReactNode;
  /** Something that changed while the form was open. */
  notice?: string;
  problem: () => string;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const [message, setMessage] = useState("");
  // A failure is about what was sent, so it goes away once the form changes.
  const [changed, setChanged] = useState(false);
  const shown = message || notice || (changed ? "" : error);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const found = problem();
    setMessage(found);
    setChanged(false);
    if (!found) onSubmit();
  }
  return (
    <form aria-label={label} noValidate onSubmit={submit} onChange={() => { setMessage(""); setChanged(true); }} className="grid grid-cols-1 gap-3">
      {children}
      {shown && <p role="alert" className="m-0 text-ui-meta leading-5 text-rose-800">{shown}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && <Button variant="outline" size="sm" disabled={saving} onClick={onCancel}>{cancelLabel}</Button>}
        {extra}
        <Button type="submit" size="sm" loading={saving}>{submitLabel}</Button>
      </div>
    </form>
  );
}

function TextField({ label, value, onChange, max, rows = 2, disabled, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; max: number; rows?: number; disabled: boolean; placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-ui-meta font-medium">{label}</label>
      <textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} maxLength={max} rows={rows} readOnly={disabled} placeholder={placeholder} className={textareaClass} />
    </div>
  );
}

const emptySlot: SlotInput = { date: "", time: "" };
const chosenSlots = (slots: SlotInput[]) => slots.filter(({ date }) => date).map(slotToIso);

function SlotFields({ min = MIN_SLOTS, chooser, slots, onChange, disabled }: {
  min?: number;
  /** Who picks one of these times. */
  chooser: "Chuyên gia" | "Người gửi";
  slots: SlotInput[]; onChange: (slots: SlotInput[]) => void; disabled: boolean;
}) {
  const helpId = useId();
  const [range] = useState(() => { const now = Date.now(); return { min: vietnamDate(now), max: vietnamDate(now, MAX_DAYS_AHEAD) }; });
  const change = (index: number, value: Partial<SlotInput>) =>
    onChange(slots.map((slot, position) => position === index ? { ...slot, ...value } : slot));
  return (
    <fieldset aria-describedby={helpId} className="m-0 space-y-2 border-0 p-0">
      <legend className="p-0 text-ui-meta font-medium">Khung giờ bạn có thể gặp</legend>
      <p id={helpId} className="m-0 text-ui-caption leading-5 text-slate-600">Chọn {min}–{MAX_SLOTS} khung giờ. {chooser} sẽ chọn một trong số đó.</p>
      {slots.map((slot, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input type="date" aria-label={`Ngày của khung giờ ${index + 1}`} min={range.min} max={range.max} value={slot.date} disabled={disabled} className="min-w-0 flex-1" onChange={(event) => change(index, { date: event.target.value })} />
          <NativeSelect aria-label={`Giờ bắt đầu của khung giờ ${index + 1}`} value={slot.time} disabled={disabled} className="min-w-0 flex-1" onChange={(event) => change(index, { time: event.target.value })}>
            <option value="">Chọn giờ</option>
            {slotTimes.map((time) => <option key={time} value={time}>{time}</option>)}
          </NativeSelect>
          {slots.length > min && (
            <Button variant="ghost" size="icon-lg" aria-label={`Xóa khung giờ ${index + 1}`} disabled={disabled} onClick={() => onChange(slots.filter((_, position) => position !== index))}><X aria-hidden="true" /></Button>
          )}
        </div>
      ))}
      {slots.length < MAX_SLOTS && (
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onChange([...slots, emptySlot])}><Plus aria-hidden="true" />Thêm khung giờ</Button>
      )}
    </fieldset>
  );
}

const linkClass = "h-auto p-0 text-ui-meta";

/** Requester: one free time from the expert's schedule, or own times when none fits or there is no schedule. */
function useTimeChoice(free: FreeSlots, disabled: boolean) {
  const [manual, setManual] = useState(false);
  const [date, setDate] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [slots, setSlots] = useState([emptySlot, emptySlot]);
  const dateId = useId(), timeId = useId();
  const available = free.slots.length > 0;
  const days = slotsByDay(free.slots);
  const day = days.find((item) => item.date === date);
  // Someone else may take the chosen time while the form is open.
  const taken = Boolean(startsAt) && !free.slots.includes(startsAt);
  const scheduled = available && !manual;
  return {
    notice: scheduled && taken ? TAKEN : "",
    problem: () => !scheduled ? slotsProblem(slots, Date.now()) : taken ? TAKEN : startsAt ? "" : "Vui lòng chọn ngày và giờ gặp.",
    value: () => scheduled ? { startsAt } : { slots: chosenSlots(slots) },
    fields: scheduled ? (
      <fieldset className="m-0 space-y-2 border-0 p-0">
        <legend className="p-0 text-ui-meta font-medium">Chọn giờ hẹn với chuyên gia</legend>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <label htmlFor={dateId} className="text-ui-caption text-slate-600">Ngày</label>
            <NativeSelect id={dateId} value={day ? date : ""} disabled={disabled} className="w-full min-w-0" onChange={(event) => { setDate(event.target.value); setStartsAt(""); }}>
              <option value="">Chọn ngày</option>
              {days.map((item) => <option key={item.date} value={item.date}>{formatDay(item.date)}</option>)}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <label htmlFor={timeId} className="text-ui-caption text-slate-600">Giờ</label>
            <NativeSelect id={timeId} value={taken ? "" : startsAt} disabled={disabled || !day} className="w-full min-w-0" onChange={(event) => setStartsAt(event.target.value)}>
              <option value="">{day ? "Chọn giờ" : "Chọn ngày trước"}</option>
              {day?.times.map((item) => <option key={item.startsAt} value={item.startsAt}>{item.time}</option>)}
            </NativeSelect>
          </div>
        </div>
        <Button variant="link" size="sm" disabled={disabled} className={linkClass} onClick={() => setManual(true)}>Không có giờ phù hợp? Đề xuất giờ khác</Button>
      </fieldset>
    ) : (
      <div className="space-y-3">
        {free.hasSchedule && !available && <p className="m-0 text-ui-meta leading-5 text-slate-700">Chuyên gia đã kín lịch trong {MAX_DAYS_AHEAD} ngày tới. Bạn vẫn có thể đề xuất giờ của mình.</p>}
        <SlotFields chooser="Chuyên gia" slots={slots} onChange={setSlots} disabled={disabled} />
        {available && <Button variant="link" size="sm" disabled={disabled} className={linkClass} onClick={() => setManual(false)}>Quay lại chọn giờ có sẵn</Button>}
      </div>
    ),
  };
}

export function BookingForm({ free, onSubmit, ...state }: FormState & { free: FreeSlots; onSubmit: (input: BookExpertMeeting) => void }) {
  const [question, setQuestion] = useState("");
  const time = useTimeChoice(free, state.saving);
  return (
    <MeetingForm
      {...state} label="Đặt lịch gặp online" submitLabel="Gửi yêu cầu gặp" notice={time.notice}
      problem={() => textProblem("nội dung cần trao đổi", question, MEETING_TEXT_MAX.question) || time.problem()}
      onSubmit={() => onSubmit({ question: question.trim(), ...time.value() })}
    >
      <TextField label="Bạn muốn trao đổi điều gì?" value={question} onChange={setQuestion} max={MEETING_TEXT_MAX.question} disabled={state.saving} placeholder="Ví dụ: Điều 5 phạt 8% có ổn không?" />
      {time.fields}
    </MeetingForm>
  );
}

/** Requester: none of the expert's times fit, so pick a free one or offer new ones. */
export function ReproposeForm({ free, onSubmit, ...state }: FormState & { free: FreeSlots; onSubmit: (input: MeetingAction) => void }) {
  const time = useTimeChoice(free, state.saving);
  return (
    <MeetingForm
      {...state} cancelLabel="Quay lại" label="Chọn giờ khác" submitLabel="Gửi giờ mới" notice={time.notice} problem={time.problem}
      onSubmit={() => { const value = time.value(); onSubmit("startsAt" in value ? { action: "pick_free", startsAt: value.startsAt! } : { action: "repropose", slots: value.slots }); }}
    >
      {time.fields}
    </MeetingForm>
  );
}

/** Expert: busy at every requested time, so offer others; the room link comes along and the requester's choice settles it. */
export function CounterForm({ onSubmit, ...state }: FormState & { onSubmit: (input: MeetingAction) => void }) {
  const [slots, setSlots] = useState([emptySlot]);
  const [link, setLink] = useState("");
  return (
    <MeetingForm
      {...state} cancelLabel="Quay lại" label="Đề xuất giờ khác" submitLabel="Gửi đề xuất"
      problem={() => slotsProblem(slots, Date.now(), 1) || (isMeetLink(link) ? "" : LINK_HELP)}
      onSubmit={() => onSubmit({ action: "counter", slots: chosenSlots(slots), link: link.trim() })}
    >
      <SlotFields min={1} chooser="Người gửi" slots={slots} onChange={setSlots} disabled={state.saving} />
      <MeetLinkField value={link} onChange={setLink} disabled={state.saving} />
      <p className="m-0 text-ui-caption leading-5 text-slate-600">Người gửi chọn một khung giờ là lịch được xác nhận ngay với link này.</p>
    </MeetingForm>
  );
}

function MeetLinkField({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button asChild variant="secondary" size="sm">
          <a href="https://meet.google.com/new" target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Tạo phòng Meet</a>
        </Button>
        <span className="text-ui-caption text-slate-600">Mở Google Meet ở tab mới, rồi sao chép link phòng.</span>
      </div>
      <label htmlFor={id} className="block text-ui-meta font-medium">Link phòng</label>
      <Input id={id} inputMode="url" autoComplete="off" value={value} maxLength={300} disabled={disabled} placeholder="https://meet.google.com/abc-defg-hij" onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function SlotChoice({ legend, slots, value, onChange, disabled }: { legend: string; slots: string[]; value: string; onChange: (slot: string) => void; disabled: boolean }) {
  const name = useId();
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="p-0 text-ui-meta font-medium">{legend}</legend>
      {slots.map((slot) => (
        <label key={slot} className="flex cursor-pointer items-center gap-2 py-1 text-ui">
          <input type="radio" name={name} value={slot} checked={value === slot} disabled={disabled} onChange={() => onChange(slot)} className="size-4 accent-primary" />
          {formatMeetingTime(slot)}
        </label>
      ))}
    </fieldset>
  );
}
const choiceProblem = (startsAt: string) =>
  !startsAt ? "Vui lòng chọn một khung giờ." : Date.parse(startsAt) <= Date.now() ? "Giờ này đã qua. Vui lòng chọn giờ khác." : "";

type AnswerProps = FormState & {
  meeting: ExpertMeeting;
  onSubmit: (input: MeetingAction) => void;
  /** Opens the form that offers other times. */
  onOtherTimes: () => void;
};

/** Expert: picks one of the requester's times and pastes the room link. */
export function ConfirmForm({ meeting, onSubmit, onOtherTimes, ...state }: AnswerProps) {
  const [startsAt, setStartsAt] = useState(meeting.slots.length === 1 ? meeting.slots[0] : "");
  const [link, setLink] = useState("");
  return (
    <MeetingForm
      {...state} cancelLabel="Từ chối" label="Xác nhận lịch gặp" submitLabel="Xác nhận lịch"
      extra={<Button variant="outline" size="sm" disabled={state.saving} onClick={onOtherTimes}>Đề xuất giờ khác</Button>}
      problem={() => choiceProblem(startsAt) || (isMeetLink(link) ? "" : LINK_HELP)}
      onSubmit={() => onSubmit({ action: "confirm", startsAt, link: link.trim() })}
    >
      <SlotChoice legend={meeting.fromSchedule ? "Khung giờ người gửi chọn" : "Chọn một khung giờ người gửi đề xuất"} slots={meeting.slots} value={startsAt} onChange={setStartsAt} disabled={state.saving} />
      <MeetLinkField value={link} onChange={setLink} disabled={state.saving} />
    </MeetingForm>
  );
}

/** Requester: picks one of the expert's times, which settles the meeting. */
export function AcceptForm({ meeting, onSubmit, onOtherTimes, ...state }: AnswerProps) {
  const [startsAt, setStartsAt] = useState("");
  return (
    <MeetingForm
      {...state} cancelLabel="Hủy lịch" label="Chọn giờ chuyên gia đề xuất" submitLabel="Xác nhận lịch"
      extra={<Button variant="outline" size="sm" disabled={state.saving} onClick={onOtherTimes}>Chọn giờ khác</Button>}
      problem={() => choiceProblem(startsAt)}
      onSubmit={() => onSubmit({ action: "accept", startsAt })}
    >
      <SlotChoice legend="Chọn một khung giờ chuyên gia đề xuất" slots={meeting.slots} value={startsAt} onChange={setStartsAt} disabled={state.saving} />
    </MeetingForm>
  );
}

export function LinkForm({ onSubmit, ...state }: FormState & { onSubmit: (input: MeetingAction) => void }) {
  const [link, setLink] = useState("");
  return (
    <MeetingForm {...state} label="Đổi link phòng" submitLabel="Lưu link" problem={() => isMeetLink(link) ? "" : LINK_HELP} onSubmit={() => onSubmit({ action: "change_link", link: link.trim() })}>
      <MeetLinkField value={link} onChange={setLink} disabled={state.saving} />
    </MeetingForm>
  );
}

/** Expert: writes what was agreed and which findings it concerns. */
export function MinutesForm({ meeting, findings, onSubmit, ...state }: FormState & {
  meeting: ExpertMeeting;
  findings: MeetingFinding[];
  onSubmit: (input: MeetingAction) => void;
}) {
  const [minutes, setMinutes] = useState(meeting.minutes ?? "");
  const [linked, setLinked] = useState<string[]>(() => meeting.findings.map((finding) => finding.id));
  return (
    <MeetingForm
      {...state} label="Biên bản cuộc gặp" submitLabel="Lưu biên bản"
      problem={() => textProblem("biên bản", minutes, MEETING_TEXT_MAX.minutes)}
      onSubmit={() => onSubmit({
        action: "record", minutes: minutes.trim(),
        // A finding may have been removed since it was linked.
        findingIds: linked.filter((id) => findings.some((finding) => finding.id === id)),
      })}
    >
      <TextField label="Biên bản (người gửi sẽ đọc được)" value={minutes} onChange={setMinutes} max={MEETING_TEXT_MAX.minutes} rows={3} disabled={state.saving} placeholder="Ví dụ: Hai bên thống nhất đề nghị giảm mức phạt ở Điều 5 còn 5%." />
      {findings.length > 0 && (
        <fieldset className="m-0 border-0 p-0">
          <legend className="p-0 text-ui-meta font-medium">Vấn đề đã trao đổi (không bắt buộc)</legend>
          <div className="mt-1 max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white px-3 py-1">
            {findings.map((finding) => (
              <label key={finding.id} className="flex cursor-pointer items-start gap-2 py-1 text-ui-meta leading-5">
                <input type="checkbox" checked={linked.includes(finding.id)} disabled={state.saving} className="mt-0.5 size-4 shrink-0 accent-primary"
                  onChange={(event) => { const { checked } = event.target; setLinked((current) => checked ? [...current, finding.id] : current.filter((id) => id !== finding.id)); }} />
                {finding.title}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </MeetingForm>
  );
}

const closingCopy = {
  decline: { title: "Từ chối lịch gặp", submit: "Từ chối lịch", placeholder: "Ví dụ: Tuần này tôi kín lịch, bạn chọn giờ khác giúp nhé." },
  cancel: { title: "Hủy lịch gặp", submit: "Hủy lịch", placeholder: "Ví dụ: Tôi có việc đột xuất." },
};

export function ReasonForm({ mode, required, onSubmit, ...state }: FormState & {
  mode: keyof typeof closingCopy;
  required: boolean;
  onSubmit: (input: MeetingAction) => void;
}) {
  const [reason, setReason] = useState("");
  const copy = closingCopy[mode];
  return (
    <MeetingForm
      {...state} cancelLabel="Quay lại" label={copy.title} submitLabel={copy.submit}
      problem={() => required || reason.trim() ? textProblem("lý do", reason, MEETING_TEXT_MAX.reason) : ""}
      onSubmit={() => {
        const text = reason.trim();
        onSubmit(mode === "decline" ? { action: "decline", reason: text } : { action: "cancel", ...(text ? { reason: text } : {}) });
      }}
    >
      <TextField label={required ? "Lý do (người gửi sẽ đọc được)" : "Lý do (không bắt buộc)"} value={reason} onChange={setReason} max={MEETING_TEXT_MAX.reason} disabled={state.saving} placeholder={copy.placeholder} />
    </MeetingForm>
  );
}

export function NoShowForm({ onSubmit, ...state }: FormState & { onSubmit: (input: MeetingAction) => void }) {
  return (
    <MeetingForm {...state} cancelLabel="Quay lại" label="Người gửi vắng mặt" submitLabel="Xác nhận vắng mặt" problem={() => ""} onSubmit={() => onSubmit({ action: "no_show" })}>
      <p className="m-0 text-ui-meta leading-6 text-slate-700">Ghi nhận người gửi không tham gia. Họ có thể đặt lại lịch khác.</p>
    </MeetingForm>
  );
}
