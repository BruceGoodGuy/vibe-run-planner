export function calendarValue(date: Date) {
  // DayPicker's TZDate exposes calendar fields through these getters.
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calendarLabel(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return `${day}/${month}/${year}`;
}
