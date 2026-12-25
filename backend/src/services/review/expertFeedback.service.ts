import { FilterQuery, Types } from 'mongoose';
import { AccessTokenPayload } from '../../middlewares/auth.middleware';
import { AppError } from '../../errors/AppError';
import {
  ExpertFeedback,
  ExpertFeedbackModel,
  FEEDBACK_EDIT_DAYS,
  LOW_RATING_MAX,
} from '../../models/expertFeedback.model';
import { UserModel } from '../../models/user.model';
import { decryptField } from '../../utils/fieldEncryption';
import {
  FeedbackPeriod,
  ManagedFeedbackQuery,
  OwnFeedbackQuery,
  SaveExpertFeedback,
} from '../../validations/expertFeedback.validation';
import { resolveReportPeriods } from '../reporting/reportPeriods';
import { conversation } from './expertChat.service';

const EDIT_WINDOW_MS = FEEDBACK_EDIT_DAYS * 24 * 60 * 60 * 1000;

type StoredFeedback = Pick<ExpertFeedback, 'attempt' | 'rating' | 'result' | 'comment'> & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

const editableUntil = (feedback: { createdAt: Date }) =>
  new Date(feedback.createdAt.getTime() + EDIT_WINDOW_MS);

/** Queries use lean(), which skips the schema getter, so the comment is decrypted here. */
function feedbackView(feedback: StoredFeedback) {
  return {
    id: String(feedback._id),
    attempt: feedback.attempt,
    rating: feedback.rating,
    comment: feedback.comment ? String(decryptField(feedback.comment)) : null,
    result: feedback.result,
    createdAt: feedback.createdAt,
    updatedAt: feedback.updatedAt,
  };
}

/** Only the person who sent the request rates it, under the same access rule as the chat. */
async function requesterConversation(
  actor: AccessTokenPayload,
  reviewId: string,
  attempt?: number,
) {
  const access = await conversation(actor, reviewId, attempt);
  if (access.senderType !== 'requester')
    throw AppError.forbidden('Chỉ người gửi yêu cầu được đánh giá chuyên gia.');
  return access;
}

function requesterView(
  access: Awaited<ReturnType<typeof requesterConversation>>,
  feedback: StoredFeedback | null,
) {
  const until = feedback ? editableUntil(feedback) : null;
  const finished = access.status === 'approved' || access.status === 'returned';
  return {
    attempt: access.attempt,
    status: access.status,
    canRate: finished && Boolean(access.expertId) && (!until || until > new Date()),
    editableUntil: until,
    feedback: feedback ? feedbackView(feedback) : null,
  };
}

export async function getExpertFeedback(
  actor: AccessTokenPayload,
  reviewId: string,
  attempt?: number,
) {
  const access = await requesterConversation(actor, reviewId, attempt);
  const feedback = await ExpertFeedbackModel.findOne({
    expertReviewId: access.current._id,
    attempt: access.attempt,
  }).lean<StoredFeedback>();
  return requesterView(access, feedback);
}

/** Creates the rating of a finished attempt, or changes it within the edit window. */
export async function saveExpertFeedback(
  actor: AccessTokenPayload,
  reviewId: string,
  input: SaveExpertFeedback,
) {
  const access = await requesterConversation(actor, reviewId, input.attempt);
  const { status: result, expertId, current } = access;
  if ((result !== 'approved' && result !== 'returned') || !expertId)
    throw AppError.conflict(
      'Chỉ có thể đánh giá sau khi chuyên gia kết thúc lần xác minh.',
      'FEEDBACK_NOT_OPEN',
    );
  const key = { expertReviewId: current._id, attempt: access.attempt };
  if (await ExpertFeedbackModel.exists(key)) {
    const updated = await ExpertFeedbackModel.findOneAndUpdate(
      { ...key, createdAt: { $gt: new Date(Date.now() - EDIT_WINDOW_MS) } },
      input.comment
        ? { $set: { rating: input.rating, comment: input.comment } }
        : { $set: { rating: input.rating }, $unset: { comment: '' } },
      { new: true, runValidators: true },
    ).lean<StoredFeedback>();
    if (!updated)
      throw AppError.conflict(
        `Đánh giá chỉ sửa được trong ${FEEDBACK_EDIT_DAYS} ngày sau khi gửi.`,
        'FEEDBACK_LOCKED',
      );
    return { ...requesterView(access, updated), created: false };
  }
  try {
    const created = await ExpertFeedbackModel.create({
      ...key,
      reviewId: current.reviewId,
      contractId: current.contractId,
      expertId,
      requestedBy: actor.sub,
      result,
      rating: input.rating,
      ...(input.comment ? { comment: input.comment } : {}),
    });
    const stored = await ExpertFeedbackModel.findById(created._id).lean<StoredFeedback>();
    return { ...requesterView(access, stored), created: true };
  } catch (err) {
    if ((err as { code?: number }).code === 11000)
      throw AppError.conflict('Bạn đã đánh giá lần xác minh này. Vui lòng tải lại.', 'FEEDBACK_EXISTS');
    throw err;
  }
}

function periodFilter(period: FeedbackPeriod): FilterQuery<ExpertFeedback> {
  if (period === 'all') return {};
  const { current } = resolveReportPeriods({ period, comparison: 'none' });
  return { createdAt: { $gte: current.from, $lt: current.to } };
}

type RatingSummary = { average: number | null; count: number; lowCount: number };
const NO_RATINGS: RatingSummary = { average: null, count: 0, lowCount: 0 };

async function ratingSummaries(match: FilterQuery<ExpertFeedback>) {
  const rows = await ExpertFeedbackModel.aggregate<RatingSummary & { _id: Types.ObjectId }>([
    { $match: match },
    {
      $group: {
        _id: '$expertId',
        average: { $avg: '$rating' },
        count: { $sum: 1 },
        lowCount: { $sum: { $cond: [{ $lte: ['$rating', LOW_RATING_MAX] }, 1, 0] } },
      },
    },
  ]);
  return new Map(
    rows.map(({ _id, average, count, lowCount }) => [String(_id), { average, count, lowCount }]),
  );
}

/** An expert's own ratings: the totals of the period and a page of comments. */
export async function listOwnFeedback(expertId: string, query: OwnFeedbackQuery) {
  const match = { expertId: new Types.ObjectId(expertId), ...periodFilter(query.period) };
  const [summaries, rows] = await Promise.all([
    ratingSummaries(match),
    ExpertFeedbackModel.find(match)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean<StoredFeedback[]>(),
  ]);
  const summary = summaries.get(expertId) ?? NO_RATINGS;
  return { summary, items: rows.map(feedbackView), total: summary.count };
}

/** Manager: every active expert, plus former experts who were rated in the period. */
export async function listExpertRatings(period: FeedbackPeriod) {
  const summaries = await ratingSummaries(periodFilter(period));
  const experts = await UserModel.find({
    $or: [
      { platformRole: 'expert', deletedAt: null },
      { _id: { $in: [...summaries.keys()] } },
    ],
  })
    .select('name email')
    .lean();
  return experts
    .map((expert) => ({
      id: String(expert._id),
      name: expert.name,
      email: expert.email,
      ...(summaries.get(String(expert._id)) ?? NO_RATINGS),
    }))
    .sort(
      (a, b) =>
        (b.average ?? 0) - (a.average ?? 0) ||
        b.count - a.count ||
        a.name.localeCompare(b.name, 'vi'),
    );
}

/** Manager: ratings and comments of every expert. The conversation itself is never exposed. */
export async function listManagedFeedback(query: ManagedFeedbackQuery) {
  const match: FilterQuery<ExpertFeedback> = periodFilter(query.period);
  if (query.expertId) match.expertId = new Types.ObjectId(query.expertId);
  if (query.rating)
    match.rating = query.rating === 'low' ? { $lte: LOW_RATING_MAX } : Number(query.rating);
  const [rows, total] = await Promise.all([
    ExpertFeedbackModel.find(match)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean<(StoredFeedback & { expertId: Types.ObjectId; requestedBy: Types.ObjectId })[]>(),
    ExpertFeedbackModel.countDocuments(match),
  ]);
  const people = await UserModel.find({
    _id: { $in: rows.flatMap((row) => [row.expertId, row.requestedBy]) },
  })
    .select('name')
    .lean();
  const names = new Map(people.map((person) => [String(person._id), person.name]));
  const nameOf = (id: Types.ObjectId) => names.get(String(id)) ?? 'Tài khoản đã xóa';
  return {
    items: rows.map((row) => ({
      ...feedbackView(row),
      expert: { id: String(row.expertId), name: nameOf(row.expertId) },
      requesterName: nameOf(row.requestedBy),
    })),
    total,
  };
}
