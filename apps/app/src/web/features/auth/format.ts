const TZ = 'Asia/Ho_Chi_Minh';
const DATE = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TZ,
});
const DAY_MONTH = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  timeZone: TZ,
});
const TIME = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: TZ,
  hourCycle: 'h23',
});

const part = (parts: Intl.DateTimeFormatPart[], type: 'day' | 'month' | 'year') =>
  parts.find((p) => p.type === type)?.value ?? '';

// Ghép từ `formatToParts` vì `vi-VN` cho `{day, month}` ra `08-12` thay vì `08/12` (T06).
/** `08/12/2026` theo giờ Việt Nam. */
export const formatDate = (iso: string): string => {
  const p = DATE.formatToParts(new Date(iso));
  return `${part(p, 'day')}/${part(p, 'month')}/${part(p, 'year')}`;
};
/** `08/12` theo giờ Việt Nam. */
export const formatDayMonth = (iso: string): string => {
  const p = DAY_MONTH.formatToParts(new Date(iso));
  return `${part(p, 'day')}/${part(p, 'month')}`;
};

/** `08/12 06:05` theo giờ Việt Nam. */
export const formatLoginTime = (iso: string): string =>
  `${formatDayMonth(iso)} ${TIME.format(new Date(iso))}`;
