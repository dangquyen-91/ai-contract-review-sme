/** `HH:mm` in Vietnamese time. */
export type TimeRange = { from: string; to: string };
/** The expert's free time. A date replaces the weekly ranges of that day; no ranges means a day off. */
export type ExpertSchedule = {
  /** `day` is 0 (Sunday) to 6 (Saturday). */
  weekly: (TimeRange & { day: number })[];
  dates: { date: string; ranges: TimeRange[] }[];
};
/** A meeting ahead. It stays when the schedule changes, even outside the new ranges. */
export type ScheduledMeeting = { id: string; reviewId: string; status: "confirmed" | "proposed"; startsAt: string; inSchedule: boolean };
export type OwnSchedule = ExpertSchedule & { meetings: ScheduledMeeting[] };
/** What a requester can pick from. */
export type FreeSlots = { hasSchedule: boolean; slots: string[] };
