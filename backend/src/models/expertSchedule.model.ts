import { Schema, model, Types, InferSchemaType } from 'mongoose';

/** `HH:mm` in Vietnamese time, on the hour or half hour. */
const range = {
  from: { type: String, required: true },
  to: { type: String, required: true },
};

/** When an expert can meet requesters online. Edited only by that expert. */
const expertScheduleSchema = new Schema(
  {
    expertId: { type: Types.ObjectId, ref: 'User', required: true, unique: true },
    /** Repeats every week; `day` is 0 (Sunday) to 6 (Saturday). */
    weekly: [{ _id: false, day: { type: Number, required: true }, ...range }],
    /** Replaces the weekly ranges on one `YYYY-MM-DD` date; no ranges means a day off. */
    dates: [
      {
        _id: false,
        date: { type: String, required: true },
        ranges: [{ _id: false, ...range }],
      },
    ],
  },
  { timestamps: true },
);

export type ExpertSchedule = InferSchemaType<typeof expertScheduleSchema>;
export const ExpertScheduleModel = model('ExpertSchedule', expertScheduleSchema);
