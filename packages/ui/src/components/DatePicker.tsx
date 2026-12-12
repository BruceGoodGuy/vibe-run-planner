import { lazy, Suspense } from 'react';
import { Spinner } from './Spinner';

export type DatePickerProps = {
  value: string;
  onChange: (value: string) => void;
  today: string;
  min?: string;
  max?: string;
  desktop?: boolean;
};

const Calendar = lazy(() => import('./DatePickerCalendar'));

export function DatePicker(props: DatePickerProps) {
  return (
    <Suspense fallback={<Spinner />}>
      <Calendar {...props} />
    </Suspense>
  );
}
