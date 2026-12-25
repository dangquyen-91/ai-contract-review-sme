import mongoose, { ClientSession, HydratedDocument, Types } from 'mongoose';
import { AccessTokenPayload } from '../../middlewares/auth.middleware';
import { AppError } from '../../errors/AppError';
import { ContractModel } from '../../models/contract.model';
import { ExpertMeeting, ExpertMeetingModel, isExpired } from '../../models/expertMeeting.model';
import { ExpertReviewModel } from '../../models/expertReview.model';
import { RiskFindingModel } from '../../models/riskFinding.model';
import { BookExpertMeeting, UpdateExpertMeeting } from '../../validations/expertMeeting.validation';
import { conversation } from './expertChat.service';
import { freeStarts, isReserved, lockExpertTimes, MAX_DAYS_AHEAD } from './expertSchedule.service';
import { displayMaskFor } from './verification.service';

const MINUTE = 60 * 1000;
/** Both sides can enter the room, and the expert can write the minutes, this long before the start. */
const JOIN_BEFORE_MS = 15 * MINUTE;
/** The requester counts as absent only after this long. */
const NO_SHOW_AFTER_MS = 10 * MINUTE;

type Access = Awaited<ReturnType<typeof conversation>>;
type Meeting = HydratedDocument<ExpertMeeting>;

const latestMeeting = (access: Access, db?: ClientSession) =>
  ExpertMeetingModel.findOne({ expertReviewId: access.current._id, attempt: access.attempt })
    .sort({ _id: -1 })
    .session(db ?? null);

/** The stored status, or `expired` once nobody can take an offered time any more. */
const statusOf = (meeting: Meeting, now?: number) =>
  isExpired(meeting, now) ? 'expired' : meeting.status;

/** What this side can do now. The page shows these actions and every write checks them again. */
function permissions(access: Access, meeting: Meeting | null, now = Date.now()) {
  const expert = access.canSend && access.senderType === 'expert';
  const requester = access.canSend && access.senderType === 'requester';
  const status = meeting && statusOf(meeting, now);
  const confirmed = status === 'confirmed';
  const startsAt = meeting?.startsAt?.getTime() ?? Infinity;
  const roomOpen = now >= startsAt - JOIN_BEFORE_MS;
  return {
    canBook: requester && (!status || ['no_show', 'declined', 'cancelled', 'expired'].includes(status)),
    canConfirm: expert && status === 'proposed',
    canAnswer: requester && status === 'countered',
    canChangeLink: expert && confirmed,
    canJoin: access.canSend && confirmed && roomOpen,
    canRecord: expert && (status === 'held' || (confirmed && roomOpen)),
    canMarkNoShow: expert && confirmed && now >= startsAt + NO_SHOW_AFTER_MS,
    // Once the start has passed only the expert can say how the meeting ended.
    canCancel:
      (requester &&
        (status === 'proposed' || status === 'countered' || (confirmed && now < startsAt))) ||
      (expert && (confirmed || status === 'countered')),
  };
}

const REQUIRED = {
  confirm: 'canConfirm',
  decline: 'canConfirm',
  counter: 'canConfirm',
  accept: 'canAnswer',
  repropose: 'canAnswer',
  pick_free: 'canAnswer',
  change_link: 'canChangeLink',
  record: 'canRecord',
  no_show: 'canMarkNoShow',
  cancel: 'canCancel',
} as const satisfies Record<UpdateExpertMeeting['action'], keyof ReturnType<typeof permissions>>;

async function linkedFindings(access: Access, meeting: Meeting) {
  if (!meeting.findingIds?.length) return [];
  const findings = await RiskFindingModel.find({
    _id: { $in: meeting.findingIds },
    reviewId: meeting.reviewId,
  })
    .select('title')
    .lean();
  // Experts read contract data masked, here as in their workspace.
  let mask = (text: string) => text;
  if (access.senderType === 'expert') {
    const contract = await ContractModel.findById(meeting.contractId).select('type').lean();
    mask = await displayMaskFor(String(meeting.reviewId), contract?.type);
  }
  return findings.map((finding) => ({ id: String(finding._id), title: mask(finding.title ?? '') }));
}

async function view(access: Access, meeting: Meeting | null) {
  const status = meeting && statusOf(meeting);
  // An expired offer was left open by the side that had to answer it.
  const late = meeting?.status === 'proposed' ? 'expert' : 'requester';
  return {
    attempt: access.attempt,
    status: access.status,
    permissions: permissions(access, meeting),
    meeting: meeting && {
      id: meeting.id as string,
      status,
      question: meeting.question,
      slots: meeting.slots,
      fromSchedule: meeting.fromSchedule ?? false,
      startsAt: meeting.startsAt ?? null,
      // Both sides get the room once a time is agreed; until then only the expert who pasted it.
      link:
        status === 'confirmed' ||
        (status === 'countered' && access.senderType === 'expert')
          ? (meeting.link ?? null)
          : null,
      minutes: meeting.minutes ?? null,
      findings: await linkedFindings(access, meeting),
      closeReason: meeting.closeReason ?? null,
      closedBy: status === 'expired' ? late : (meeting.closedBy ?? null),
    },
  };
}

export async function getExpertMeeting(
  actor: AccessTokenPayload,
  reviewId: string,
  attempt?: number,
) {
  const access = await conversation(actor, reviewId, attempt);
  return view(access, await latestMeeting(access));
}

/** The times a requester can pick. Says nothing about why the others are missing. */
export async function listFreeSlots(actor: AccessTokenPayload, reviewId: string, attempt?: number) {
  const access = await conversation(actor, reviewId, attempt);
  const meeting = await latestMeeting(access);
  const { canBook, canAnswer } = permissions(access, meeting);
  const slots =
    canBook || canAnswer ? await freeStarts(String(access.current.expertId), meeting?.id) : null;
  return { hasSchedule: Boolean(slots), slots: slots ?? [] };
}

/** Writes the verification, so meeting changes serialize against each other, approval and return. */
async function lockAttempt(access: Access, db: ClientSession) {
  const locked =
    access.canSend &&
    (await ExpertReviewModel.updateOne(
      {
        _id: access.current._id,
        attempt: access.attempt,
        status: 'in_progress',
        expertId: access.current.expertId,
      },
      { $inc: { __v: 1 } },
      { session: db },
    ));
  if (!locked || !locked.matchedCount)
    throw AppError.conflict(
      'Chỉ có thể hẹn gặp khi chuyên gia đang xác minh. Vui lòng tải lại.',
      'MEETING_CLOSED',
    );
}

const assertFuture = (startsAt: Date) => {
  if (startsAt.getTime() <= Date.now())
    throw AppError.badRequest('Giờ gặp đã qua. Vui lòng chọn giờ khác.', 'MEETING_TIME_PAST');
};

function assertBookable(slots: Date[]) {
  slots.forEach(assertFuture);
  const latest = Date.now() + MAX_DAYS_AHEAD * 24 * 60 * MINUTE;
  if (slots.some((slot) => slot.getTime() > latest))
    throw AppError.badRequest(`Chỉ có thể đặt lịch trong ${MAX_DAYS_AHEAD} ngày tới.`);
}

const timeTaken = (side: Access['senderType']) =>
  AppError.conflict(
    side === 'expert'
      ? 'Bạn đã có lịch gặp khác vào giờ này. Vui lòng chọn giờ khác.'
      : 'Chuyên gia vừa có lịch khác vào giờ này. Vui lòng chọn giờ khác.',
    'MEETING_TIME_TAKEN',
  );

/** Checks a time picked from the schedule while no other write can take it. */
async function assertFree(
  expertId: string,
  startsAt: Date,
  db: ClientSession,
  exceptMeeting?: string,
) {
  await lockExpertTimes(expertId, db);
  const free = await freeStarts(expertId, exceptMeeting, db);
  if (!free?.some((time) => time.getTime() === startsAt.getTime()))
    throw AppError.conflict(
      'Giờ này không còn trống. Vui lòng chọn giờ khác.',
      'MEETING_TIME_TAKEN',
    );
}

async function assertNotReserved(meeting: Meeting, times: Date[], db: ClientSession) {
  const expertId = String(meeting.expertId);
  await lockExpertTimes(expertId, db);
  if (await isReserved(expertId, times, meeting.id, db)) throw timeTaken('expert');
}

/** Confirms one of the times the other side offered. */
function agree(meeting: Meeting, startsAt: Date) {
  if (!meeting.slots.some((slot) => slot.getTime() === startsAt.getTime()))
    throw AppError.badRequest('Vui lòng chọn một trong các giờ đã được đề xuất.');
  assertFuture(startsAt);
  meeting.set({ status: 'confirmed', startsAt });
}

export async function bookExpertMeeting(
  actor: AccessTokenPayload,
  reviewId: string,
  input: BookExpertMeeting,
) {
  if (input.slots) assertBookable(input.slots);
  return mongoose.connection.transaction(async (db) => {
    const access = await conversation(actor, reviewId, input.attempt, db);
    if (access.senderType !== 'requester')
      throw AppError.forbidden('Chỉ người gửi yêu cầu được đặt lịch gặp.');
    await lockAttempt(access, db);
    if (!permissions(access, await latestMeeting(access, db)).canBook)
      throw AppError.conflict('Lần xác minh này đã có lịch gặp.', 'MEETING_EXISTS');
    const { current } = access;
    if (input.startsAt) await assertFree(String(current.expertId), input.startsAt, db);
    const [meeting] = await ExpertMeetingModel.create(
      [
        {
          expertReviewId: current._id,
          reviewId: current.reviewId,
          contractId: current.contractId,
          attempt: access.attempt,
          requestedBy: current.requestedBy,
          expertId: current.expertId,
          question: input.question,
          slots: input.slots ?? [input.startsAt],
          fromSchedule: Boolean(input.startsAt),
        },
      ],
      { session: db },
    );
    return view(access, meeting);
  });
}

async function applyAction(
  meeting: Meeting,
  side: Access['senderType'],
  input: UpdateExpertMeeting,
  db: ClientSession,
) {
  switch (input.action) {
    case 'confirm':
      agree(meeting, input.startsAt);
      await assertNotReserved(meeting, [input.startsAt], db);
      meeting.set({ link: input.link });
      return;
    case 'accept':
      agree(meeting, input.startsAt);
      return;
    case 'counter':
      assertBookable(input.slots);
      await assertNotReserved(meeting, input.slots, db);
      meeting.set({
        status: 'countered',
        slots: input.slots,
        fromSchedule: false,
        link: input.link,
      });
      return;
    case 'repropose':
      assertBookable(input.slots);
      meeting.set({ status: 'proposed', slots: input.slots, link: undefined });
      return;
    case 'pick_free':
      await assertFree(String(meeting.expertId), input.startsAt, db, meeting.id);
      meeting.set({
        status: 'proposed',
        slots: [input.startsAt],
        fromSchedule: true,
        link: undefined,
      });
      return;
    case 'change_link':
      meeting.set({ link: input.link });
      return;
    case 'record': {
      const findingIds = [...new Set(input.findingIds)];
      const known = await RiskFindingModel.countDocuments({
        _id: { $in: findingIds },
        reviewId: meeting.reviewId,
      }).session(db);
      if (known !== findingIds.length)
        throw AppError.badRequest('Có vấn đề không thuộc kết quả rà soát này. Vui lòng tải lại.');
      meeting.set({
        status: 'held',
        minutes: input.minutes,
        findingIds: findingIds.map((id) => new Types.ObjectId(id)),
      });
      return;
    }
    case 'no_show':
      meeting.set({ status: 'no_show', closedBy: side });
      return;
    case 'decline':
      meeting.set({ status: 'declined', closeReason: input.reason, closedBy: side });
      return;
    case 'cancel':
      if (side === 'expert' && !input.reason)
        throw AppError.badRequest('Vui lòng cho người gửi biết lý do hủy lịch.');
      meeting.set({ status: 'cancelled', closeReason: input.reason, closedBy: side });
  }
}

export async function updateExpertMeeting(
  actor: AccessTokenPayload,
  reviewId: string,
  input: UpdateExpertMeeting,
) {
  let side: Access['senderType'] = 'expert';
  try {
    return await mongoose.connection.transaction(async (db) => {
      const access = await conversation(actor, reviewId, input.attempt, db);
      side = access.senderType;
      await lockAttempt(access, db);
      const meeting = await latestMeeting(access, db);
      if (
        !meeting ||
        meeting.id !== input.meetingId ||
        !permissions(access, meeting)[REQUIRED[input.action]]
      )
        throw AppError.conflict(
          'Lịch gặp đã thay đổi hoặc chưa đến lúc thực hiện thao tác này. Vui lòng tải lại.',
          'MEETING_CHANGED',
        );
      await applyAction(meeting, access.senderType, input, db);
      await meeting.save({ session: db });
      return view(access, meeting);
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw timeTaken(side);
    throw err;
  }
}
