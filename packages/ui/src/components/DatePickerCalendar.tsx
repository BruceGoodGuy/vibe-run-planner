import { DayPicker, TZDate } from 'react-day-picker';
import { vi } from 'react-day-picker/locale/vi';
import { IconChevronLeft, IconChevronRight } from '../icons/Icon';
import { cn } from '../lib/cn';
import { calendarValue } from './calendar-date';
import type { DatePickerProps } from './DatePicker';

function calendarDate(value: string) {
  return new TZDate(`${value}T12:00:00Z`, 'UTC');
}

export default function DatePickerCalendar({
  value,
  today,
  min,
  max,
  onChange,
  desktop,
}: DatePickerProps) {
  const first = min ? calendarDate(min) : undefined;
  const last = max ? calendarDate(max) : undefined;
  const selected = value ? calendarDate(value) : undefined;
  return (
    <DayPicker
      mode="single"
      required
      locale={vi}
      weekStartsOn={1}
      timeZone="UTC"
      today={calendarDate(today)}
      selected={selected}
      defaultMonth={selected ?? first ?? calendarDate(today)}
      startMonth={first}
      endMonth={last}
      disabled={[...(first ? [{ before: first }] : []), ...(last ? [{ after: last }] : [])]}
      showOutsideDays={desktop}
      fixedWeeks={desktop}
      onSelect={(date) => {
        if (date) onChange(calendarValue(date));
      }}
      className={cn('rp-calendar', desktop && 'rp-calendar-desktop')}
      formatters={{
        formatCaption: (date) => `Tháng ${date.getMonth() + 1} năm ${date.getFullYear()}`,
        formatWeekdayName: (date) => (date.getDay() === 0 ? 'CN' : `T${date.getDay() + 1}`),
      }}
      classNames={{
        nav: 'rp-calendar-nav',
        month_caption: 'rp-calendar-caption',
        month_grid: 'rp-calendar-grid',
        weekday: 'rp-calendar-weekday',
        day: 'rp-calendar-day',
        day_button: 'rp-calendar-day-button',
        selected: 'rp-calendar-selected',
        today: 'rp-calendar-today',
        outside: 'rp-calendar-outside',
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === 'left' ? <IconChevronLeft size={18} /> : <IconChevronRight size={18} />,
      }}
    />
  );
}
