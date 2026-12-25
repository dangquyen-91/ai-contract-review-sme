import type { ExpertSchedule, TimeRange } from "@/types/expert-schedule";
import { slotTimes, vietnamDate } from "./meeting";

/** Weekdays with the number the server uses. */
const WEEK = [
  { day: 1, label: "Thứ Hai" }, { day: 2, label: "Thứ Ba" }, { day: 3, label: "Thứ Tư" }, { day: 4, label: "Thứ Năm" },
  { day: 5, label: "Thứ Sáu" }, { day: 6, label: "Thứ Bảy" }, { day: 0, label: "Chủ Nhật" },
];
export const rangeTimes = [...slotTimes, "22:00"];
const MIN_RANGE_STEPS = 2;
const PRESETS: TimeRange[] = [{ from: "08:00", to: "11:00" }, { from: "14:00", to: "17:00" }, { from: "19:00", to: "21:00" }];
const overlap = (a: TimeRange, b: TimeRange) => a.from < b.to && b.from < a.to;

/** The range a new row starts with: the next usual one that is still free. */
export const nextRange = (ranges: TimeRange[]): TimeRange =>
  PRESETS.find((preset) => !ranges.some((range) => overlap(range, preset))) ?? { from: "", to: "" };

/** What is wrong with the ranges of one day, or "". */
export function rangesProblem(ranges: TimeRange[]) {
  if (ranges.some(({ from, to }) => !from || !to)) return "Vui lòng chọn giờ bắt đầu và giờ kết thúc.";
  if (ranges.some(({ from, to }) => rangeTimes.indexOf(to) - rangeTimes.indexOf(from) < MIN_RANGE_STEPS))
    return "Giờ kết thúc phải sau giờ bắt đầu ít nhất 1 tiếng.";
  if (ranges.some((range, index) => ranges.slice(index + 1).some((other) => overlap(range, other))))
    return "Các khung giờ trong một ngày không được chồng lên nhau.";
  return "";
}

/** "4,5 giờ" of free time in one day; valid ranges start and end on half hours. */
export function hoursLabel(ranges: TimeRange[]) {
  const steps = ranges.reduce((total, { from, to }) => total + rangeTimes.indexOf(to) - rangeTimes.indexOf(from), 0);
  return `${(steps / 2).toLocaleString("vi-VN")} giờ`;
}

const dateLabel = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit" });
/** "Thứ Hai, 28/12" for a `YYYY-MM-DD` date. */
export function formatDay(date: string) {
  const parts = Object.fromEntries(dateLabel.formatToParts(new Date(`${date}T00:00:00Z`)).map(({ type, value }) => [type, value]));
  return `${parts.weekday}, ${parts.day}/${parts.month}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** The weekday number of a `YYYY-MM-DD` date, as in `WEEK`. */
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const weekdayName = (date: string) => WEEK.find(({ day }) => day === weekdayOf(date))!.label;
export const mondayOf = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7));
/** "04/01" */
export const shortDate = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;

/** The ranges that count on a date, and whether they are its `own` instead of the weekly ones. */
export function rangesOn({ weekly, dates }: ExpertSchedule, date: string): { ranges: TimeRange[]; own: boolean } {
  const own = dates.find((item) => item.date === date);
  if (own) return { ranges: own.ranges, own: true };
  const day = weekdayOf(date);
  return { ranges: weekly.filter((item) => item.day === day).map(({ from, to }) => ({ from, to })), own: false };
}
/** Changes the weekday of `date` in every week; dates with their own ranges keep them. */
export function setEveryWeek({ weekly, dates }: ExpertSchedule, date: string, ranges: TimeRange[]): ExpertSchedule {
  const day = weekdayOf(date);
  return { dates, weekly: [...weekly.filter((item) => item.day !== day), ...ranges.map((range) => ({ day, ...range }))] };
}
/** Gives one date its own ranges, or with `null` the weekly ones again. */
export function setOneDate({ weekly, dates }: ExpertSchedule, date: string, ranges: TimeRange[] | null): ExpertSchedule {
  const others = dates.filter((item) => item.date !== date);
  return { weekly, dates: ranges ? [...others, { date, ranges }].sort((a, b) => a.date.localeCompare(b.date)) : others };
}

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
/** Free starts grouped by Vietnamese date, in the order given. */
export function slotsByDay(slots: string[]) {
  const days = new Map<string, { startsAt: string; time: string }[]>();
  for (const startsAt of slots) {
    const at = Date.parse(startsAt);
    const date = vietnamDate(at);
    const time = new Date(at + VIETNAM_OFFSET_MS).toISOString().slice(11, 16);
    days.set(date, [...(days.get(date) ?? []), { startsAt, time }]);
  }
  return [...days].map(([date, times]) => ({ date, times }));
}
