import { z } from 'zod';
import { LocalDateSchema } from './local-date';
import { WorkoutEditSchema } from './plan-edit';
import { PlanImportTextSchema } from './plan-import';

/** Vị trí đau trên màn check-in (quy tắc app theo màn mẫu MCheckin, Penn duyệt T22). */
export const PAIN_LOCATIONS = ['calf', 'knee', 'shin', 'achilles', 'foot'] as const;
export const PainLocationSchema = z.enum(PAIN_LOCATIONS);
export type PainLocation = z.infer<typeof PainLocationSchema>;

/** Danh sách vị trí đau, không trùng. Rỗng nghĩa là không đau. */
export const CheckinPainSchema = z
  .array(PainLocationSchema)
  .max(PAIN_LOCATIONS.length)
  .refine((list) => new Set(list).size === list.length, { message: 'duplicate' });

// Ghi chú nhiều dòng: chặn ký tự điều khiển (trừ xuống dòng), surrogate lẻ và ký tự đổi chiều bidi.
export const CheckinNoteSchema = z
  .string()
  .regex(/^(?:[^\p{Cc}\p{Cs}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]|\n)*$/u)
  .trim()
  .max(500);

const id = z.string().trim().min(1).max(128);

/** Body của `POST /api/activities/:id/checkin`. `clientId` chống gửi trùng (và cho hàng đợi T31). */
export const CheckinRequestSchema = z.strictObject({
  clientId: z.uuid(),
  rpe: z.int().min(0).max(10),
  pain: CheckinPainSchema,
  shoeId: id.nullable(),
  note: CheckinNoteSchema,
});
export type CheckinRequest = z.infer<typeof CheckinRequestSchema>;

/** Body của `POST /api/shoes`. Bỏ trống mốc thay thì dùng mốc mặc định của app. */
export const ShoeCreateSchema = z.strictObject({
  name: PlanImportTextSchema.max(60),
  initialDistanceM: z.int().min(0).max(5_000_000),
  replaceAtM: z.int().min(100_000).max(3_000_000).optional(),
});
export type ShoeCreate = z.infer<typeof ShoeCreateSchema>;

export const ShoeWearSchema = z.strictObject({
  id,
  name: z.string(),
  totalM: z.number().min(0),
  replaceAtM: z.number().positive(),
  remainingM: z.number(),
  warn: z.boolean(),
});
export type ShoeWear = z.infer<typeof ShoeWearSchema>;

export const CheckinActivitySchema = z.strictObject({
  id,
  name: z.string().nullable(),
  localDate: LocalDateSchema,
  startAt: z.string(),
  distanceM: z.number().min(0),
  durationS: z.number().min(0),
});
export type CheckinActivity = z.infer<typeof CheckinActivitySchema>;

export const CheckinEntrySchema = z.strictObject({
  rpe: z.int().min(0).max(10),
  pain: CheckinPainSchema,
  shoeId: id.nullable(),
  note: z.string(),
  createdAt: z.string(),
});
export type CheckinEntry = z.infer<typeof CheckinEntrySchema>;

/** `GET /api/activities/:id/checkin`. `fitRpe` để sẵn chỗ: đọc RPE từ FIT là task riêng. */
export const CheckinViewSchema = z.strictObject({
  activity: CheckinActivitySchema,
  checkin: CheckinEntrySchema.nullable(),
  fitRpe: z.null(),
  shoes: z.array(ShoeWearSchema),
});
export type CheckinView = z.infer<typeof CheckinViewSchema>;

export const CheckinSavedSchema = z.strictObject({
  load: z.strictObject({
    recomputed: z.boolean(),
    sessionRpe: z.number().nullable(),
  }),
  shoe: ShoeWearSchema.nullable(),
  painStreak: z.array(PainLocationSchema),
  proposal: z.strictObject({ id, date: LocalDateSchema }).nullable(),
});
export type CheckinSaved = z.infer<typeof CheckinSavedSchema>;

export const PendingCheckinsSchema = z.strictObject({
  items: z.array(CheckinActivitySchema),
});
export type PendingCheckins = z.infer<typeof PendingCheckinsSchema>;

/**
 * Đề xuất do quy tắc đau tạo (T22): đổi một bài nặng thành chạy nhẹ. Chỉ chờ duyệt, không tự áp
 * dụng (spec §5, §11.1). Hộp thư và nút áp dụng ở T28.
 */
export const PainProposalDiffV1Schema = z.strictObject({
  format: z.literal('runplanner.proposal.pain-skip-hard/v1'),
  planId: id,
  planRevision: z.string().min(1).max(256),
  workoutId: id,
  locations: z.array(PainLocationSchema).min(1),
  activityIds: z.array(id).length(2),
  edit: WorkoutEditSchema,
});
export type PainProposalDiffV1 = z.infer<typeof PainProposalDiffV1Schema>;
