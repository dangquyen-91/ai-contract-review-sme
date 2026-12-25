import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { decryptOnSerialize, encryptedString } from '../utils/fieldEncryption';

/** `proposed`: the expert answers the requester's times. `countered`: the requester answers the expert's. */
export const EXPERT_MEETING_STATUSES = [
  'proposed',
  'countered',
  'confirmed',
  'held',
  'no_show',
  'declined',
  'cancelled',
] as const;
/** Meetings start on the hour or half hour and have no fixed length: only equal starts count as a clash. */
export const MEETING_START_STEP_MINUTES = 30;

/** An online meeting (Google Meet) between the requester and the expert of one verification attempt. */
const expertMeetingSchema = new Schema(
  {
    expertReviewId: { type: Types.ObjectId, ref: 'ExpertReview', required: true },
    reviewId: { type: Types.ObjectId, ref: 'Review', required: true },
    contractId: { type: Types.ObjectId, ref: 'Contract', required: true },
    attempt: { type: Number, required: true },
    requestedBy: { type: Types.ObjectId, ref: 'User', required: true },
    expertId: { type: Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: EXPERT_MEETING_STATUSES, required: true, default: 'proposed' },
    question: { type: String, required: true, ...encryptedString },
    /** The times offered by the side that proposed last. */
    slots: [{ type: Date, required: true }],
    /** The requester picked the only slot from the expert's schedule, which reserves it. */
    fromSchedule: { type: Boolean },
    startsAt: { type: Date },
    link: { type: String, ...encryptedString },
    minutes: { type: String, ...encryptedString },
    findingIds: { type: [{ type: Types.ObjectId, ref: 'RiskFinding' }], default: undefined },
    closeReason: { type: String, ...encryptedString },
    closedBy: { type: String, enum: ['requester', 'expert'] },
  },
  { timestamps: true, ...decryptOnSerialize },
);

expertMeetingSchema.index({ expertReviewId: 1, attempt: 1, _id: -1 });
expertMeetingSchema.index({ contractId: 1 });
expertMeetingSchema.index(
  { expertId: 1, startsAt: 1 },
  { unique: true, partialFilterExpression: { status: 'confirmed' } },
);

export type ExpertMeeting = InferSchemaType<typeof expertMeetingSchema>;

/** Meetings to settle before the expert can approve. Offers whose times have all passed are over, see `isExpired`. */
export const openMeetingFilter = () => ({
  $or: [
    { status: 'confirmed' },
    { status: { $in: ['proposed', 'countered'] }, slots: { $gt: new Date() } },
  ],
});
/** Nobody answered before the last offered time. Worked out when read, so no job has to close it. */
export const isExpired = ({ status, slots }: Pick<ExpertMeeting, 'status' | 'slots'>, now = Date.now()) =>
  (status === 'proposed' || status === 'countered') && slots.every((slot) => slot.getTime() <= now);

export const ExpertMeetingModel = model('ExpertMeeting', expertMeetingSchema);
