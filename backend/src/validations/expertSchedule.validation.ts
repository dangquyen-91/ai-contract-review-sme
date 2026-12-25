import { z } from 'zod';

/** Free starts are offered one hour apart, so a shorter range would offer nothing. */
const MIN_RANGE_MINUTES = 60;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):(00|30)$/, 'Giờ phải bắt đầu vào phút 00 hoặc 30.');
const range = { from: time, to: time };
const isLongEnough = ({ from, to }: { from: string; to: string }) =>
  minutes(to) - minutes(from) >= MIN_RANGE_MINUTES;
const TOO_SHORT = 'Giờ kết thúc phải sau giờ bắt đầu ít nhất 1 tiếng.';
const OVERLAP = 'Các khung giờ trong một ngày không được chồng lên nhau.';

const overlaps = (ranges: { from: string; to: string }[]) => {
  const sorted = [...ranges].sort((a, b) => a.from.localeCompare(b.from));
  return sorted.some((item, index) => index > 0 && item.from < sorted[index - 1].to);
};
const isCalendarDate = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

export const saveExpertScheduleSchema = z
  .object({
    weekly: z
      .array(
        z
          .object({ day: z.number().int().min(0).max(6), ...range })
          .strict()
          .refine(isLongEnough, TOO_SHORT),
      )
      .max(70)
      .refine(
        (items) => ![0, 1, 2, 3, 4, 5, 6].some((day) => overlaps(items.filter((item) => item.day === day))),
        OVERLAP,
      ),
    dates: z
      .array(
        z
          .object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDate, 'Ngày không hợp lệ.'),
            ranges: z
              .array(z.object(range).strict().refine(isLongEnough, TOO_SHORT))
              .max(10)
              .refine((ranges) => !overlaps(ranges), OVERLAP),
          })
          .strict(),
      )
      .max(100)
      .refine(
        (items) => new Set(items.map((item) => item.date)).size === items.length,
        'Mỗi ngày ngoại lệ chỉ được khai báo một lần.',
      ),
  })
  .strict();

export type SaveExpertSchedule = z.infer<typeof saveExpertScheduleSchema>;
