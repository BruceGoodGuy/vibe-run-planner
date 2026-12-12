export type DatePickerProps = {
  value: string;
  onChange: (value: string) => void;
  today: string;
  min?: string;
  max?: string;
  desktop?: boolean;
};

/** Civil dates use local noon so parsing does not apply a UTC offset. */
export function calendarDate(value: string) {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(year, month - 1, day);
  return date;
}

export function calendarValue(date: Date) {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calendarLabel(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return `${day}/${month}/${year}`;
}
