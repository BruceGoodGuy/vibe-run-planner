const vietnamCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Ngày dạng `YYYY-MM-DD` theo giờ Việt Nam, không phụ thuộc múi giờ của máy. */
export function vietnamDate(date: Date) {
  const parts = vietnamCalendar.formatToParts(date);
  return ['year', 'month', 'day']
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join('-');
}
