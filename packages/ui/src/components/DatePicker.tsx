import { lazy, Suspense } from 'react';
import type { DatePickerProps } from './calendar-date';
import { Spinner } from './Spinner';

export type { DatePickerProps } from './calendar-date';

const Calendar = lazy(() => import('./DatePickerCalendar'));

export function DatePicker(props: DatePickerProps) {
  return (
    <Suspense fallback={<Spinner />}>
      <Calendar {...props} />
    </Suspense>
  );
}
