import { isApiClientError } from "@/lib/api/client";
import type { ChatParticipant } from "@/types/expert-consultation";
import type { ExpertMeeting, ExpertMeetingState } from "@/types/expert-meeting";

export const MEETING_TEXT_MAX = { question: 500, reason: 500, minutes: 3000 } as const;
export const MIN_SLOTS = 2;
export const MAX_SLOTS = 5;
export const MAX_DAYS_AHEAD = 14;
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Start times offered in the booking form: every half hour from 07:00 to 21:30. */
export const slotTimes = Array.from({ length: 30 }, (_, index) =>
  `${String(7 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`);

/** The Vietnamese calendar date `days` after `now`, as a date input expects it. */
export const vietnamDate = (now: number, days = 0) =>
  new Date(now + VIETNAM_OFFSET_MS + days * DAY_MS).toISOString().slice(0, 10);

export type SlotInput = { date: string; time: string };
export const slotToIso = ({ date, time }: SlotInput) => new Date(`${date}T${time}:00+07:00`).toISOString();

/** "14:00, Thứ Hai 28/12/2026", in Vietnamese time whatever the browser's time zone. */
export function formatMeetingTime(value: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value)).map(({ type, value: text }) => [type, text]));
  return `${parts.hour}:${parts.minute}, ${parts.weekday} ${parts.day}/${parts.month}/${parts.year}`;
}

/** What is wrong with a text field, or "" when it can be sent. */
export function textProblem(label: string, value: string, max: number) {
  const text = value.trim();
  if (!text) return `Vui lòng nhập ${label}.`;
  if (text.length > max) return `Tối đa ${max.toLocaleString("vi-VN")} ký tự.`;
  if (text.startsWith("enc:v1:")) return "Nội dung không được bắt đầu bằng mã lưu trữ enc:v1:.";
  return "";
}

export function slotsProblem(slots: SlotInput[], now: number, min = MIN_SLOTS) {
  const filled = slots.filter(({ date, time }) => date || time);
  if (filled.some(({ date, time }) => !date || !time)) return "Vui lòng chọn cả ngày và giờ.";
  if (filled.length < min) return `Vui lòng chọn ${min}–${MAX_SLOTS} khung giờ.`;
  const times = filled.map((slot) => Date.parse(slotToIso(slot)));
  if (new Set(times).size < times.length) return "Các khung giờ không được trùng nhau.";
  if (times.some((time) => time <= now)) return "Có khung giờ đã qua. Vui lòng chọn giờ khác.";
  if (times.some((time) => time > now + MAX_DAYS_AHEAD * DAY_MS)) return `Chỉ có thể đặt lịch trong ${MAX_DAYS_AHEAD} ngày tới.`;
  return "";
}

export const isMeetLink = (value: string) =>
  /^(?:https:\/\/)?meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:[?#].*)?$/i.test(value.trim());

/** One line on how the latest meeting ended without taking place. */
export function closedMeetingText(meeting: ExpertMeeting, participant: ChatParticipant) {
  const by = meeting.closedBy === participant ? "Bạn" : meeting.closedBy === "expert" ? "Chuyên gia" : "Người gửi";
  if (meeting.status === "declined") return `${by} đã từ chối lịch gặp.`;
  if (meeting.status === "cancelled") return `${by} đã hủy lịch gặp.`;
  if (meeting.status === "expired") return `${by} chưa kịp trả lời nên yêu cầu gặp đã hết hạn.`;
  return participant === "requester" ? "Bạn đã vắng mặt ở lịch gặp trước." : "Người gửi đã vắng mặt ở lịch gặp.";
}

/** The other side ended or missed the meeting, which the button points out until the next booking. */
export function endedByOther(meeting: ExpertMeeting | null | undefined, participant: ChatParticipant) {
  return Boolean(meeting && ["declined", "cancelled", "expired"].includes(meeting.status) && meeting.closedBy !== participant);
}

/** Label of the button that opens the meeting dialog, or "" when there is nothing to open. */
export function meetingButtonLabel({ meeting, permissions }: Pick<ExpertMeetingState, "meeting" | "permissions">, participant: ChatParticipant) {
  if (meeting && endedByOther(meeting, participant)) {
    const by = participant === "requester" ? "Chuyên gia" : "Người gửi";
    if (meeting.status === "expired") return `${by} chưa kịp trả lời`;
    return `${by} đã ${meeting.status === "declined" ? "từ chối" : "hủy"} lịch gặp`;
  }
  if (permissions.canBook) return "Đặt lịch gặp online";
  if (!meeting) return "";
  if (meeting.status === "proposed") return participant === "expert" ? "Có yêu cầu gặp online" : "Chờ xác nhận lịch gặp";
  if (meeting.status === "countered") return participant === "expert" ? "Chờ người gửi chọn giờ" : "Chuyên gia đề xuất giờ khác";
  if (meeting.status === "confirmed" && meeting.startsAt) return `Lịch gặp: ${formatMeetingTime(meeting.startsAt)}`;
  return meeting.status === "held" ? "Biên bản cuộc gặp" : "Lịch gặp online";
}

export function meetingError(error: unknown) {
  if (!error) return "";
  if (isApiClientError(error) && error.status && error.status < 500) return error.message;
  return "Chưa lưu được lịch gặp. Vui lòng kiểm tra kết nối rồi thử lại.";
}
