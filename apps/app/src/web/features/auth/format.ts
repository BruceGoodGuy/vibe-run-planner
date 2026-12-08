const DATE = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const DAY_MONTH = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/** `08/12/2026` theo giờ Việt Nam. */
export const formatDate = (iso: string): string => DATE.format(new Date(iso));
/** `08/12` theo giờ Việt Nam. */
export const formatDayMonth = (iso: string): string => DAY_MONTH.format(new Date(iso));
