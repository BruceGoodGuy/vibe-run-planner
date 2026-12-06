import { z } from 'zod';

/** Ngày lịch không gắn múi giờ, dạng `YYYY-MM-DD` (ARCHITECTURE §5). */
export const LocalDateSchema = z.iso.date().brand<'LocalDate'>();

export type LocalDate = z.infer<typeof LocalDateSchema>;
