import { z } from 'zod';
import { MEETING_START_STEP_MINUTES } from '../models/expertMeeting.model';
import { ENCRYPTED_PREFIX } from '../utils/fieldEncryption';

const SLOT_MS = MEETING_START_STEP_MINUTES * 60 * 1000;
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Mã không hợp lệ.');
const attempt = z.number().int().min(1).max(100000);
const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} không được để trống.`)
    .max(max, `${label} tối đa ${max.toLocaleString('vi-VN')} ký tự.`)
    .refine(
      (value) => !value.startsWith(ENCRYPTED_PREFIX),
      `${label} bắt đầu bằng ký hiệu dành riêng cho hệ thống.`,
    );
const slot = z
  .string()
  .datetime()
  .refine(
    (value) => new Date(value).getTime() % SLOT_MS === 0,
    'Giờ gặp phải bắt đầu vào phút 00 hoặc 30.',
  )
  .transform((value) => new Date(value));

const MAX_SLOTS = 5;
/** Times offered by hand. */
const slots = (min: number) =>
  z
    .array(slot)
    .min(min, `Vui lòng chọn ${min}–${MAX_SLOTS} khung giờ.`)
    .max(MAX_SLOTS, `Vui lòng chọn ${min}–${MAX_SLOTS} khung giờ.`)
    .refine(
      (values) => new Set(values.map((value) => value.getTime())).size === values.length,
      'Các khung giờ không được trùng nhau.',
    )
    .transform((values) => [...values].sort((a, b) => a.getTime() - b.getTime()));

/** Accepts the link as Google Meet shows or copies it and stores one canonical form. */
const meetLink = z
  .string()
  .trim()
  .max(300)
  .regex(
    /^(?:https:\/\/)?meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:[?#].*)?$/i,
    'Link phòng phải có dạng https://meet.google.com/abc-defg-hij.',
  )
  .transform(
    (value) =>
      `https://meet.google.com/${/[a-z]{3}-[a-z]{4}-[a-z]{3}/i.exec(value)![0].toLowerCase()}`,
  );

export const expertMeetingQuerySchema = z
  .object({ attempt: z.coerce.number().pipe(attempt).optional() })
  .strict();

export const bookExpertMeetingSchema = z
  .object({
    attempt,
    question: text('Nội dung cần trao đổi', 500),
    slots: slots(2).optional(),
    /** One of the expert's free times instead of `slots`. */
    startsAt: slot.optional(),
  })
  .strict()
  .refine((input) => !input.slots !== !input.startsAt, 'Vui lòng chọn khung giờ gặp.');

const target = { attempt, meetingId: objectId };
export const updateExpertMeetingSchema = z.discriminatedUnion('action', [
  z.object({ ...target, action: z.literal('confirm'), startsAt: slot, link: meetLink }).strict(),
  z.object({ ...target, action: z.literal('counter'), slots: slots(1), link: meetLink }).strict(),
  z.object({ ...target, action: z.literal('accept'), startsAt: slot }).strict(),
  z.object({ ...target, action: z.literal('repropose'), slots: slots(2) }).strict(),
  z.object({ ...target, action: z.literal('pick_free'), startsAt: slot }).strict(),
  z.object({ ...target, action: z.literal('change_link'), link: meetLink }).strict(),
  z
    .object({
      ...target,
      action: z.literal('record'),
      minutes: text('Biên bản', 3000),
      findingIds: z.array(objectId).max(100).default([]),
    })
    .strict(),
  z.object({ ...target, action: z.literal('no_show') }).strict(),
  z.object({ ...target, action: z.literal('decline'), reason: text('Lý do', 500) }).strict(),
  z
    .object({ ...target, action: z.literal('cancel'), reason: text('Lý do', 500).optional() })
    .strict(),
]);

export type BookExpertMeeting = z.infer<typeof bookExpertMeetingSchema>;
export type UpdateExpertMeeting = z.infer<typeof updateExpertMeetingSchema>;
