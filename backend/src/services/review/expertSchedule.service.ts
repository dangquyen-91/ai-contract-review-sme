import { ClientSession } from 'mongoose';
import { ExpertMeetingModel, isExpired } from '../../models/expertMeeting.model';
import { ExpertScheduleModel } from '../../models/expertSchedule.model';
import { SaveExpertSchedule } from '../../validations/expertSchedule.validation';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Requesters book at most this far ahead, from the schedule or with their own times. */
export const MAX_DAYS_AHEAD = 14;
/** Free starts are this far apart, from each other and from the expert's other meetings. */
const SPACING_MS = HOUR;
/** Leaves the expert time to create the room. */
const MIN_NOTICE_MS = HOUR;

type Range = { from: string; to: string };
type Schedule = {
  weekly: (Range & { day: number })[];
  dates: { date: string; ranges: Range[] }[];
};

/** The Vietnamese calendar date (UTC+7 all year) at `time`. */
const vietnamDate = (time: number) => new Date(time + 7 * HOUR).toISOString().slice(0, 10);
const startOf = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`).getTime();

function rangesOn(schedule: Schedule, date: string): Range[] {
  const own = schedule.dates.find((item) => item.date === date);
  if (own) return own.ranges;
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return schedule.weekly.filter((item) => item.day === day);
}

/** Starts the schedule offers from `now` on, before other meetings are taken out. */
function scheduledStarts(schedule: Schedule, now: number) {
  const starts: number[] = [];
  for (let day = 0; day <= MAX_DAYS_AHEAD; day++) {
    const date = vietnamDate(now + day * DAY);
    for (const { from, to } of rangesOn(schedule, date))
      for (let at = startOf(date, from); at + SPACING_MS <= startOf(date, to); at += SPACING_MS)
        if (at >= now + MIN_NOTICE_MS && at <= now + MAX_DAYS_AHEAD * DAY) starts.push(at);
  }
  return starts.sort((a, b) => a - b);
}

/** Times that are agreed, offered by the expert, or picked from the schedule and waiting for the expert. */
const reserved = (expertId: string) => ({
  expertId,
  $or: [{ status: { $in: ['confirmed', 'countered'] } }, { status: 'proposed', fromSchedule: true }],
});

/** The expert's free starts, or null without a schedule. `exceptMeeting` is the one being rearranged. */
export async function freeStarts(
  expertId: string,
  exceptMeeting?: string,
  db?: ClientSession,
) {
  const now = Date.now();
  const schedule = await ExpertScheduleModel.findOne({ expertId }).session(db ?? null).lean();
  const today = vietnamDate(now);
  if (!schedule?.weekly.length && !schedule?.dates.some((item) => item.date >= today)) return null;
  const meetings = await ExpertMeetingModel.find({
    ...reserved(expertId),
    ...(exceptMeeting ? { _id: { $ne: exceptMeeting } } : {}),
  })
    .select('status slots startsAt')
    .session(db ?? null)
    .lean();
  const busy = meetings.flatMap((meeting) =>
    (meeting.status === 'confirmed' && meeting.startsAt ? [meeting.startsAt] : meeting.slots).map(
      (time) => time.getTime(),
    ),
  );
  return scheduledStarts(schedule, now)
    .filter((start) => !busy.some((time) => Math.abs(time - start) < SPACING_MS))
    .map((start) => new Date(start));
}

/**
 * Makes writes that take one of the expert's times wait for each other. Without a schedule there is
 * nothing to lock: nobody can pick a free time, and the unique index keeps confirmed starts apart.
 */
export const lockExpertTimes = (expertId: string, db: ClientSession) =>
  ExpertScheduleModel.updateOne({ expertId }, { $inc: { __v: 1 } }, { session: db });

/** True when another requester's agreed or picked meeting starts at one of `times`. */
export const isReserved = (
  expertId: string,
  times: Date[],
  exceptMeeting: string,
  db: ClientSession,
) =>
  ExpertMeetingModel.exists({
    expertId,
    _id: { $ne: exceptMeeting },
    $or: [
      { status: 'confirmed', startsAt: { $in: times } },
      { status: 'proposed', fromSchedule: true, slots: { $in: times } },
    ],
  }).session(db);

/** The expert's own schedule with the meetings ahead, which a change of schedule never moves. */
export async function getOwnSchedule(expertId: string) {
  const now = Date.now();
  const [stored, meetings] = await Promise.all([
    ExpertScheduleModel.findOne({ expertId }).lean(),
    ExpertMeetingModel.find({ ...reserved(expertId), status: { $in: ['confirmed', 'proposed'] } })
      .select('reviewId status slots startsAt')
      .lean(),
  ]);
  const schedule: Schedule = { weekly: stored?.weekly ?? [], dates: stored?.dates ?? [] };
  const today = vietnamDate(now);
  return {
    weekly: schedule.weekly,
    dates: schedule.dates.filter((item) => item.date >= today),
    meetings: meetings
      .filter((meeting) => !isExpired(meeting, now))
      .map((meeting) => ({
        id: String(meeting._id),
        reviewId: String(meeting.reviewId),
        status: meeting.status,
        startsAt: meeting.startsAt ?? meeting.slots[0],
      }))
      .filter(({ startsAt }) => startsAt.getTime() > now - HOUR)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .map((meeting) => {
        const date = vietnamDate(meeting.startsAt.getTime());
        const at = meeting.startsAt.getTime();
        return {
          ...meeting,
          inSchedule: rangesOn(schedule, date).some(
            ({ from, to }) => at >= startOf(date, from) && at < startOf(date, to),
          ),
        };
      }),
  };
}

export async function saveOwnSchedule(expertId: string, input: SaveExpertSchedule) {
  const today = vietnamDate(Date.now());
  const byStart = (a: { from: string }, b: { from: string }) => a.from.localeCompare(b.from);
  await ExpertScheduleModel.findOneAndUpdate(
    { expertId },
    {
      $set: {
        weekly: [...input.weekly].sort((a, b) => a.day - b.day || byStart(a, b)),
        dates: input.dates
          .filter((item) => item.date >= today)
          .map((item) => ({ ...item, ranges: [...item.ranges].sort(byStart) }))
          .sort((a, b) => a.date.localeCompare(b.date)),
      },
    },
    { upsert: true },
  );
  return getOwnSchedule(expertId);
}
