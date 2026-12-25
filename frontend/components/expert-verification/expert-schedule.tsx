"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarCheck, CalendarRange, CloudSun, Moon, Plus, Save, Sun, X, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { routes } from "@/config/routes";
import { useOwnSchedule } from "@/hooks/expert-consultation/use-expert-schedule";
import { MAX_DAYS_AHEAD, formatMeetingTime, vietnamDate } from "@/lib/expert-consultation/meeting";
import {
  addDays, formatDay, hoursLabel, mondayOf, nextRange, rangeTimes, rangesOn, rangesProblem, setEveryWeek, setOneDate, shortDate, weekdayName,
} from "@/lib/expert-consultation/schedule";
import type { ExpertSchedule, OwnSchedule, ScheduledMeeting, TimeRange } from "@/types/expert-schedule";
import { VerificationDataError, VerificationListSkeleton } from "./verification-data-state";

const cardClass = "rounded-xl border border-border bg-card";
const headingClass = "m-0 text-ui-section font-semibold";
const hintClass = "mb-0 mt-1 text-ui-meta leading-5 text-muted-foreground";

function CardHead({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-border px-5 py-4 sm:px-6">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700"><Icon aria-hidden="true" className="size-5" /></span>
      <div className="min-w-0">
        <h2 id={id} className={headingClass}>{title}</h2>
        <p className={hintClass}>{children}</p>
      </div>
    </div>
  );
}

/** Morning, afternoon and evening look different, so a week reads at a glance. */
function partOfDay(from: string): { icon: LucideIcon; className: string } {
  if (from < "12:00") return { icon: Sun, className: "border-l-amber-400 bg-amber-50 [&_svg]:text-amber-600" };
  if (from < "17:30") return { icon: CloudSun, className: "border-l-sky-500 bg-sky-50 [&_svg]:text-sky-700" };
  return { icon: Moon, className: "border-l-indigo-500 bg-indigo-50 [&_svg]:text-indigo-600" };
}

const byStart = (a: TimeRange, b: TimeRange) => a.from.localeCompare(b.from);
const dayLinkClass = "h-auto self-center p-0 text-ui-caption font-medium";
type Change = "add" | "edit" | "remove";
type Editing = { date: string; change: Change; /** The range being changed or removed. */ range?: TimeRange };

/** One date of the week: a row on phones, a timetable column from tablets up. */
function DayColumn({ date, today, ranges, own, disabled, onEdit, onOwn }: {
  date: string; today: string; ranges: TimeRange[]; own: boolean; disabled: boolean;
  onEdit: (editing: Editing) => void;
  /** Gives the date its own ranges, or the weekly ones again with `null`. */
  onOwn: (ranges: TimeRange[] | null) => void;
}) {
  const name = formatDay(date);
  const isToday = date === today, past = date < today;
  return (
    <div className="grid grid-cols-[8rem_1fr] md:flex md:flex-col">
      <div className={`px-4 py-3 md:border-b md:border-border md:px-2 md:text-center ${isToday ? "bg-blue-50 text-blue-800" : "md:bg-muted/50"}`}>
        <p className="m-0 text-ui font-semibold">{weekdayName(date)}</p>
        <p className={`m-0 mt-0.5 text-ui-meta ${isToday ? "font-medium" : "text-muted-foreground"}`}>{isToday && "Hôm nay, "}{shortDate(date)}</p>
        <p className={`m-0 mt-0.5 text-ui-caption ${isToday ? "" : "text-muted-foreground"}`}>{past ? "Đã qua" : hoursLabel(ranges)}</p>
      </div>
      <div role="group" aria-label={name} className={`@container flex min-w-0 flex-1 flex-col gap-2 p-2 md:min-h-48 ${ranges.length ? "" : "bg-muted"}`}>
        {own && <p className="m-0 rounded-md bg-violet-100 px-2 py-0.5 text-center text-ui-caption font-medium text-violet-800">Riêng ngày này</p>}
        {ranges.map((range) => {
          const { icon: Icon, className } = partOfDay(range.from);
          return (
            <div key={range.from} className={`flex items-center rounded-lg border-l-4 text-ui-meta font-medium text-slate-900 ${className} ${past ? "opacity-60" : ""}`}>
              <button type="button" disabled={disabled} aria-label={`${name}, sửa ${range.from} đến ${range.to}`} title="Bấm để sửa" className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-l-sm py-2.5 pl-1.5 text-left tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onEdit({ date, change: "edit", range })}>
                <Icon aria-hidden="true" className="hidden size-4 shrink-0 @min-[8.75rem]:block" />{range.from}–{range.to}
              </button>
              <button type="button" disabled={disabled} aria-label={`${name}, xóa ${range.from} đến ${range.to}`} className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md opacity-60 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5 [&_svg]:text-slate-700" onClick={() => own ? onOwn(ranges.filter((item) => item !== range)) : onEdit({ date, change: "remove", range })}><X aria-hidden="true" /></button>
            </div>
          );
        })}
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 py-1">
          <Button variant="outline" size={ranges.length ? "icon-lg" : "icon-sm"} className="rounded-full border-dashed" aria-label={`${name}, thêm khung giờ`} title="Thêm khung giờ" disabled={disabled} onClick={() => onEdit({ date, change: "add" })}><Plus aria-hidden="true" /></Button>
          {ranges.length === 0 && <span className="text-ui-caption text-muted-foreground">{own ? "Nghỉ cả ngày" : "Không nhận hẹn"}</span>}
        </div>
        {own ? <Button variant="link" size="sm" className={dayLinkClass} disabled={disabled} aria-label={`${name}, dùng lại giờ hàng tuần`} onClick={() => onOwn(null)}>Dùng giờ hàng tuần</Button>
          : !past && ranges.length > 0 && <Button variant="link" size="sm" className={dayLinkClass} disabled={disabled} aria-label={`${name}, nghỉ ngày này`} onClick={() => onOwn([])}>Nghỉ ngày này</Button>}
      </div>
    </div>
  );
}

const changeCopy: Record<Change, { title: string; submit: string }> = {
  add: { title: "Thêm khung giờ", submit: "Thêm" },
  edit: { title: "Sửa khung giờ", submit: "Cập nhật" },
  remove: { title: "Xóa khung giờ", submit: "Xóa" },
};

/** Changes one range, in every week or on this date only; only ranges that fit the day get into the schedule. */
function RangeDialog({ editing: { date, change, range: current }, ranges, own, past, onApply, onClose }: {
  editing: Editing; ranges: TimeRange[]; own: boolean; past: boolean;
  onApply: (ranges: TimeRange[], everyWeek: boolean) => void; onClose: () => void;
}) {
  const scopeName = useId();
  const [range, setRange] = useState(() => current ?? nextRange(ranges));
  // Hours usually repeat, while taking some away is mostly about one day.
  const [everyWeek, setEveryWeekScope] = useState(past || (!own && change !== "remove"));
  const [problem, setProblem] = useState("");
  const copy = changeCopy[change];
  const weekday = weekdayName(date);
  function submit(event: FormEvent) {
    event.preventDefault();
    const others = ranges.filter((item) => item.from !== current?.from);
    const next = change === "remove" ? others : [...others, range];
    const found = rangesProblem(next);
    setProblem(found);
    if (found) return;
    onApply(next.sort(byStart), everyWeek);
    onClose();
  }
  const time = (field: keyof TimeRange, label: string) => (
    <label className="grid gap-1 text-ui-meta font-medium">
      {label}
      <NativeSelect value={range[field]} className="w-full font-normal" onChange={(event) => { setProblem(""); setRange({ ...range, [field]: event.target.value }); }}>
        <option value="">Chọn giờ</option>
        {rangeTimes.map((value) => <option key={value} value={value}>{value}</option>)}
      </NativeSelect>
    </label>
  );
  const scope = (value: boolean, label: string, hint: string) => (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2.5 has-checked:border-primary has-checked:bg-accent">
      <input type="radio" name={scopeName} checked={everyWeek === value} onChange={() => setEveryWeekScope(value)} className="mt-1 size-4 shrink-0 accent-primary" />
      <span><span className="block text-ui font-medium">{label}</span><span className="text-ui-caption text-muted-foreground">{hint}</span></span>
    </label>
  );
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{formatDay(date)}{change === "remove" && `, ${range.from}–${range.to}`}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="grid gap-4">
          {change !== "remove" && <div className="grid grid-cols-2 gap-3">{time("from", "Từ")}{time("to", "Đến")}</div>}
          {own || past ? (
            <p className="m-0 text-ui-meta leading-5 text-muted-foreground">{own ? `Chỉ áp dụng cho ngày ${shortDate(date)}, vì ngày này đang có giờ riêng.` : `Ngày này đã qua, nên thay đổi áp dụng cho mọi ${weekday}.`}</p>
          ) : (
            <fieldset className="m-0 grid gap-2 border-0 p-0">
              <legend className="mb-2 p-0 text-ui-meta font-medium">Áp dụng cho</legend>
              {scope(true, `Mọi ${weekday}`, "Lặp lại mỗi tuần")}
              {scope(false, `Chỉ ngày ${shortDate(date)}`, "Các tuần khác giữ nguyên")}
            </fieldset>
          )}
          {problem && <p role="alert" className="m-0 text-ui-meta leading-5 text-rose-800">{problem}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>Hủy</Button>
            <Button type="submit" size="sm" variant={change === "remove" ? "destructive" : "default"}>{copy.submit}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UpcomingMeetings({ meetings }: { meetings: ScheduledMeeting[] }) {
  return (
    <section className={cardClass} aria-labelledby="upcoming-meetings">
      <CardHead id="upcoming-meetings" icon={CalendarCheck} title="Cuộc hẹn sắp tới">Đổi giờ nhận hẹn không làm thay đổi các cuộc hẹn này.</CardHead>
      {meetings.length === 0 ? (
        <div className="px-5 py-6 text-center text-ui sm:px-6">
          <CalendarCheck aria-hidden="true" className="mx-auto mb-2 size-8 text-muted-foreground/60" />
          <p className="m-0 font-medium">Chưa có cuộc hẹn nào</p>
          <p className={hintClass}>Khi có người đặt lịch, cuộc hẹn sẽ hiện ở đây.</p>
        </div>
      ) : (
        <ul className="m-0 list-none divide-y divide-border p-0">
          {meetings.map((meeting) => (
            <li key={meeting.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-ui sm:px-6">
              <span className="font-medium">{formatMeetingTime(meeting.startsAt)}</span>
              <Badge variant="outline" className={meeting.status === "confirmed" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}>{meeting.status === "confirmed" ? "Đã xác nhận" : "Chờ bạn xác nhận"}</Badge>
              {!meeting.inSchedule && <Badge variant="outline">Ngoài giờ nhận hẹn</Badge>}
              <Link href={`${routes.expertVerification}/${meeting.reviewId}`} className="ml-auto text-primary underline-offset-4 hover:underline">Mở yêu cầu</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const scheduleOf = ({ weekly, dates }: ExpertSchedule): ExpertSchedule => ({ weekly, dates });

function ScheduleForm({ saved, controller }: { saved: OwnSchedule; controller: ReturnType<typeof useOwnSchedule>["save"] }) {
  const [schedule, setSchedule] = useState(() => scheduleOf(saved));
  const [editing, setEditing] = useState<Editing | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [today] = useState(() => vietnamDate(Date.now()));
  const thisWeek = mondayOf(today);
  const [monday, setMonday] = useState(thisWeek);
  const [jump, setJump] = useState("");
  const { isPending: saving } = controller;
  const change = (next: ExpertSchedule) => { controller.reset(); setUnsaved(true); setSchedule(next); };
  const showWeek = (next: string) => { setJump(""); setMonday(next); };
  const outside = saved.meetings.filter((meeting) => !meeting.inSchedule).length;
  function save() {
    if (!saving) controller.mutate(schedule, { onSuccess: (result) => { setSchedule(scheduleOf(result)); setUnsaved(false); } });
  }
  return (
    <div className="space-y-5">
      <section className={cardClass} aria-labelledby="week-schedule">
        <CardHead id="week-schedule" icon={CalendarRange} title="Giờ nhận hẹn">
          Khi thêm, sửa hoặc xóa giờ, bạn chọn áp dụng <strong>mọi tuần</strong> hoặc <strong>chỉ ngày đó</strong>. Người gửi chỉ đặt được trong {MAX_DAYS_AHEAD} ngày tới, đến ngày {shortDate(addDays(today, MAX_DAYS_AHEAD))}.
        </CardHead>
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3 sm:px-6">
          <Button variant="outline" size="sm" disabled={monday <= thisWeek} onClick={() => showWeek(addDays(monday, -7))}><ArrowLeft aria-hidden="true" />Tuần trước</Button>
          <Button variant={monday === thisWeek ? "default" : "outline"} size="sm" aria-pressed={monday === thisWeek} onClick={() => showWeek(thisWeek)}><CalendarCheck aria-hidden="true" />Tuần hiện tại</Button>
          <Button variant="outline" size="sm" onClick={() => showWeek(addDays(monday, 7))}>Tuần sau<ArrowRight aria-hidden="true" /></Button>
          <label className="flex items-center gap-2 text-ui-meta text-muted-foreground md:ml-auto">
            Đến ngày
            <Input type="date" min={today} value={jump} className="w-40" onChange={(event) => { const { value } = event.target; setJump(value); if (value >= today) setMonday(mondayOf(value)); }} />
          </label>
        </div>
        <p aria-live="polite" className="m-0 border-b border-border px-5 py-2.5 text-ui font-semibold sm:px-6">Tuần {shortDate(monday)} – {shortDate(addDays(monday, 6))}/{addDays(monday, 6).slice(0, 4)}</p>
        <div className="overflow-x-auto rounded-b-xl">
          <div className="grid divide-y divide-border md:min-w-[58rem] md:grid-cols-7 md:divide-x md:divide-y-0">
            {Array.from({ length: 7 }, (_, index) => addDays(monday, index)).map((date) => (
              <DayColumn key={date} date={date} today={today} {...rangesOn(schedule, date)} disabled={saving} onEdit={setEditing} onOwn={(ranges) => change(setOneDate(schedule, date, ranges))} />
            ))}
          </div>
        </div>
      </section>

      {/* Stays in view while there is something to save. */}
      <div className={`flex flex-wrap items-center justify-end gap-3 rounded-xl border px-5 py-3 sm:px-6 ${unsaved ? "sticky bottom-4 z-10 border-amber-300 bg-amber-50 shadow-lg" : "border-border bg-card"}`}>
        <div className="min-w-0 flex-1 text-ui leading-6">
          {controller.isError && <p role="alert" className="m-0 text-rose-800">Chưa lưu được thay đổi. Vui lòng thử lại.</p>}
          {controller.isSuccess && (
            <p role="status" className="m-0 text-emerald-800">
              Đã lưu thay đổi.{outside > 0 && ` Bạn còn ${outside} cuộc hẹn ngoài giờ nhận hẹn. Các cuộc hẹn này vẫn giữ nguyên.`}
            </p>
          )}
          {!unsaved && !controller.isSuccess && <p className="m-0 text-muted-foreground">Chưa có thay đổi nào.</p>}
          {unsaved && !saving && !controller.isError && <p role="status" className="m-0 font-medium text-amber-900">Bạn có thay đổi chưa lưu.</p>}
        </div>
        <Button loading={saving} disabled={!unsaved} variant={unsaved ? "default" : "outline"} onClick={save}>{!saving && <Save aria-hidden="true" />}Lưu thay đổi</Button>
      </div>
      {editing && (
        <RangeDialog
          editing={editing} {...rangesOn(schedule, editing.date)} past={editing.date < today} onClose={() => setEditing(null)}
          onApply={(ranges, everyWeek) => change((everyWeek ? setEveryWeek : setOneDate)(schedule, editing.date, ranges))}
        />
      )}
    </div>
  );
}

/** Expert page: when requesters can book an online meeting. */
export function ExpertScheduleWorkspace() {
  const { query, save } = useOwnSchedule();
  return (
    <section className="space-y-5 text-foreground">
      <header className="max-w-2xl">
        <p className="m-0 text-ui-caption font-bold uppercase tracking-[0.08em] text-primary">Không gian chuyên gia</p>
        <h1 className="mb-0 mt-2 text-[clamp(24px,2.2vw,28px)] font-semibold leading-tight tracking-tight">Lịch hẹn</h1>
        <p className="mb-0 mt-1.5 text-ui leading-6 text-muted-foreground">Chọn khung giờ bạn nhận hẹn qua Google Meet. Người gửi chỉ thấy các giờ còn trống.</p>
      </header>
      {query.isError && !query.data && <VerificationDataError error={query.error} stale={false} refreshing={query.isFetching} onRetry={() => { void query.refetch(); }} />}
      {query.isPending && <div className={cardClass}><VerificationListSkeleton /></div>}
      {query.data && (
        <>
          <UpcomingMeetings meetings={query.data.meetings} />
          <ScheduleForm saved={query.data} controller={save} />
        </>
      )}
    </section>
  );
}
