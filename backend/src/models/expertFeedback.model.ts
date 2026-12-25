import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { decryptOnSerialize, encryptedString } from '../utils/fieldEncryption';

/** How long a requester can still change a submitted rating. */
export const FEEDBACK_EDIT_DAYS = 7;
/** Ratings up to this value need a comment and are counted as low for Managers. */
export const LOW_RATING_MAX = 2;

/**
 * The requester's rating of one finished verification attempt. It is kept apart from
 * ExpertReview because a returned request can be reopened and taken by another expert.
 */
const expertFeedbackSchema = new Schema(
  {
    expertReviewId: { type: Types.ObjectId, ref: 'ExpertReview', required: true },
    reviewId: { type: Types.ObjectId, ref: 'Review', required: true },
    contractId: { type: Types.ObjectId, ref: 'Contract', required: true },
    attempt: { type: Number, required: true },
    expertId: { type: Types.ObjectId, ref: 'User', required: true },
    requestedBy: { type: Types.ObjectId, ref: 'User', required: true },
    result: { type: String, enum: ['approved', 'returned'], required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, ...encryptedString },
  },
  { timestamps: true, ...decryptOnSerialize },
);

expertFeedbackSchema.index({ expertReviewId: 1, attempt: 1 }, { unique: true });
expertFeedbackSchema.index({ expertId: 1, createdAt: -1 });
expertFeedbackSchema.index({ createdAt: -1 });
expertFeedbackSchema.index({ contractId: 1 });

export type ExpertFeedback = InferSchemaType<typeof expertFeedbackSchema>;
export const ExpertFeedbackModel = model('ExpertFeedback', expertFeedbackSchema);
