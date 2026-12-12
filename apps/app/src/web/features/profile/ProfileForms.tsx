import {
  ProfilePatchSchema,
  type ProfilePatch,
  type ProfilePlanData,
} from '@run-planner/contracts';
import { Button, Field, SelectField } from '@run-planner/ui';
import { useState, type FormEvent, type ReactNode } from 'react';

export type ProfileFormKind =
  'race' | 'availability' | 'gym' | 'pain' | 'injury' | 'par_q' | 'effort';
type SaveProfile = (patch: ProfilePatch) => Promise<string | undefined>;
type SavedForms = ProfilePlanData['saved'];
type ProposedRace = Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>;

const raceDateError = 'Ngày race phải sau hôm nay.';
const vietnamCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function raceDateHasPassed(date: string) {
  if (!date) return false;
  const parts = vietnamCalendar.formatToParts(new Date());
  const today = ['year', 'month', 'day']
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join('-');
  return date <= today;
}

const weekdays = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const dayNumbers = weekdays.map((_, index) => index + 1);
const maxMinutes =
  ProfilePatchSchema.shape.availability.unwrap().shape.days.in.element.shape.maxMinutes.maxValue ??
  undefined;

// Diễn giải tiếng Việt theo thứ tự bảy câu chung ở trang 1 của PAR-Q+ 2023.
const parQQuestions = [
  'Bác sĩ từng cho biết bạn có bệnh tim hoặc huyết áp cao chưa?',
  'Bạn có đau ngực khi nghỉ, sinh hoạt hằng ngày hoặc vận động không?',
  'Bạn có mất thăng bằng do chóng mặt hoặc từng bất tỉnh trong 12 tháng qua không? Chọn Không nếu chóng mặt do thở quá mức, kể cả khi tập nặng.',
  'Bạn từng được chẩn đoán bệnh mạn tính nào khác ngoài bệnh tim hay huyết áp cao chưa?',
  'Bạn đang dùng thuốc kê đơn để điều trị bệnh mạn tính không?',
  'Bạn có vấn đề về xương, khớp hoặc mô mềm (cơ, dây chằng, gân) hiện tại hoặc trong 12 tháng qua mà vận động nhiều hơn có thể làm nặng thêm không? Chọn Không nếu vấn đề cũ đã hết ảnh hưởng tới khả năng vận động.',
  'Bác sĩ từng yêu cầu bạn chỉ vận động dưới sự giám sát y tế chưa?',
] as const;

function RaceFields({
  race,
  dateError,
  distances,
}: {
  race?: Partial<NonNullable<ProfilePatch['race']>>;
  dateError: boolean;
  distances?: readonly { distanceM: number; label: string }[];
}) {
  return (
    <>
      {distances ? (
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-2 text-sm font-bold">Cự ly race</legend>
          <div className="grid grid-cols-4 gap-2">
            {distances.map(({ distanceM, label }) => (
              <label key={distanceM} className="relative cursor-pointer">
                <input
                  type="radio"
                  name="distance"
                  value={distanceM / 1000}
                  required
                  defaultChecked={race?.distanceM === distanceM}
                  className="peer sr-only"
                />
                <span className="grid min-h-11 place-items-center rounded-xl border border-input-border bg-card px-1 text-sm font-bold peer-checked:border-cobalt peer-checked:bg-cobalt peer-checked:text-on-tint peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cobalt">
                  {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <Field
          label="Cự ly race (km)"
          name="distance"
          type="number"
          min="0.001"
          max="1000"
          step="any"
          required
          defaultValue={race?.distanceM && race.distanceM / 1000}
        />
      )}
      <Field
        label="Ngày race"
        name="date"
        type="date"
        required
        defaultValue={race?.date}
        error={dateError && <span role="alert">{raceDateError}</span>}
      />
      <Field
        label="Giờ xuất phát"
        name="startTime"
        type="time"
        step="60"
        required
        defaultValue={race?.startTime}
      />
      <Field
        label="Tổng leo dốc (m)"
        name="elevation"
        type="number"
        min="0"
        step="any"
        required
        defaultValue={race?.elevationGainM}
      />
    </>
  );
}

function AvailabilityFields({ saved }: { saved?: SavedForms['availability'] }) {
  return (
    <>
      <p className="m-0 text-sm text-ink-2">Để trống những ngày bạn không thể chạy.</p>
      <div className="grid grid-cols-2 gap-3">
        {weekdays.map((day, index) => (
          <Field
            key={day}
            label={`${day} (phút)`}
            name={`day-${index + 1}`}
            type="number"
            min="1"
            max={maxMinutes}
            inputMode="numeric"
            defaultValue={saved?.days.find(({ weekday }) => weekday === index + 1)?.maxMinutes}
          />
        ))}
      </div>
      <SelectField
        label="Ngày chạy dài"
        name="longRunWeekday"
        defaultValue={saved?.longRunWeekday ?? ''}
        required
      >
        <option value="" disabled>
          Chọn ngày
        </option>
        {weekdays.map((day, index) => (
          <option value={index + 1} key={day}>
            {day}
          </option>
        ))}
      </SelectField>
    </>
  );
}

function GymFields({ saved }: { saved?: SavedForms['gym'] }) {
  return (
    <>
      {[
        { name: 'legs', title: 'Tập chân', selected: saved?.legWeekdays },
        { name: 'upper', title: 'Tập thân trên', selected: saved?.upperWeekdays },
      ].map(({ name, title, selected }) => (
        <fieldset className="m-0 min-w-0 rounded-xl border border-hairline p-3" key={name}>
          <legend className="px-1 text-sm font-semibold">{title}</legend>
          <div className="grid grid-cols-2 gap-x-2">
            {weekdays.map((day, index) => (
              <label key={day} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name={name}
                  value={index + 1}
                  defaultChecked={selected?.some((weekday) => weekday === index + 1)}
                  className="size-5 accent-cobalt"
                />
                {day}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </>
  );
}

function HealthEntries({ kind }: { kind: 'pain' | 'injury' }) {
  const [entries, setEntries] = useState<number[]>([]);
  const [next, setNext] = useState(1);
  const pain = kind === 'pain';
  return (
    <>
      <p className="m-0 text-sm text-ink-2">
        {pain
          ? 'Ghi mức đau khi chạy trong 7 ngày qua. Mức 0 là không đau, 10 là đau nhất.'
          : 'Ghi các chấn thương trong 6 tháng qua.'}
      </p>
      {entries.map((id, index) => (
        <fieldset
          key={id}
          className="m-0 flex min-w-0 flex-col gap-2 rounded-xl border border-hairline p-3"
        >
          <legend className="px-1 text-sm font-semibold">
            {pain ? 'Điểm đau' : 'Chấn thương'} {index + 1}
          </legend>
          <Field label={`Vị trí ${index + 1}`} name="location" required maxLength={80} />
          {pain ? (
            <Field
              label={`Mức đau (0–10) cho vị trí ${index + 1}`}
              name="score"
              type="number"
              min="0"
              max="10"
              inputMode="numeric"
              required
            />
          ) : (
            <Field label={`Ngày chấn thương ${index + 1}`} name="injuryDate" type="date" required />
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={() => setEntries(entries.filter((entry) => entry !== id))}
          >
            Bỏ vị trí {index + 1}
          </Button>
        </fieldset>
      ))}
      {entries.length === 0 && (
        <p className="m-0 text-sm font-semibold">
          {pain ? 'Lưu để xác nhận không đau (0/10).' : 'Lưu để xác nhận không có chấn thương.'}
        </p>
      )}
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          setEntries([...entries, next]);
          setNext(next + 1);
        }}
      >
        {pain ? 'Thêm vị trí đau' : 'Thêm chấn thương'}
      </Button>
    </>
  );
}

function ParQFields({ saved }: { saved?: SavedForms['parQ'] }) {
  return (
    <>
      <p className="m-0 text-sm text-ink-2">
        Bảy câu hỏi chung theo{' '}
        <a
          className="text-cobalt underline"
          href="https://eparmedx.com/wp-content/uploads/2022/12/ParQ-Plus-Jan-2023-Image-File.pdf"
        >
          PAR-Q+ 2023
        </a>
        .
      </p>
      {parQQuestions.map((question, index) => (
        <SelectField
          key={question}
          label={`${index + 1}. ${question}`}
          name={`answer-${index}`}
          defaultValue={saved ? (saved.answers[index] ? 'yes' : 'no') : ''}
          required
        >
          <option value="" disabled>
            Chọn câu trả lời
          </option>
          <option value="no">Không</option>
          <option value="yes">Có</option>
        </SelectField>
      ))}
    </>
  );
}

function fields(
  kind: ProfileFormKind,
  initialValues: SavedForms | undefined,
  proposedRace: Partial<ProposedRace> | undefined,
  dateError: boolean,
  distances?: readonly { distanceM: number; label: string }[],
): ReactNode {
  switch (kind) {
    case 'race':
      return (
        <RaceFields
          race={
            distances
              ? { ...initialValues?.race, ...proposedRace }
              : (proposedRace ?? initialValues?.race)
          }
          dateError={dateError}
          distances={distances}
        />
      );
    case 'availability':
      return <AvailabilityFields saved={initialValues?.availability} />;
    case 'gym':
      return <GymFields saved={initialValues?.gym} />;
    case 'pain':
    case 'injury':
      return <HealthEntries kind={kind} />;
    case 'par_q':
      return <ParQFields saved={initialValues?.parQ} />;
    case 'effort':
      return (
        <Field
          label="Mã buổi chạy hết sức"
          name="activity"
          maxLength={128}
          required
          hint="Dùng mã buổi chạy đã đồng bộ từ intervals.icu, thường ở cuối địa chỉ trang hoạt động."
        />
      );
  }
}

function textValue(value: FormDataEntryValue | null | undefined) {
  return typeof value === 'string' ? value.trim() : '';
}

function readForm(kind: ProfileFormKind, data: FormData): unknown {
  const locations = () => data.getAll('location').map(textValue);
  switch (kind) {
    case 'race':
      return {
        race: {
          distanceM: Number(data.get('distance')) * 1000,
          date: textValue(data.get('date')),
          startTime: textValue(data.get('startTime')),
          elevationGainM: Number(data.get('elevation')),
        },
      };
    case 'availability':
      return {
        availability: {
          days: dayNumbers.flatMap((weekday) => {
            const value = data.get(`day-${weekday}`);
            return value ? [{ weekday, maxMinutes: Number(value) }] : [];
          }),
          longRunWeekday: Number(data.get('longRunWeekday')),
        },
      };
    case 'gym':
      return {
        gym: {
          legWeekdays: data.getAll('legs').map(Number),
          upperWeekdays: data.getAll('upper').map(Number),
        },
      };
    case 'pain': {
      const names = locations();
      if (new Set(names.map((name) => name.toLocaleLowerCase('vi-VN'))).size !== names.length)
        return null;
      const scores = data.getAll('score');
      return {
        pain: {
          locations: Object.fromEntries(names.map((name, index) => [name, Number(scores[index])])),
        },
      };
    }
    case 'injury': {
      const dates = data.getAll('injuryDate');
      return {
        injuries: {
          entries: locations().map((location, index) => ({
            location,
            date: textValue(dates[index]),
          })),
        },
      };
    }
    case 'par_q': {
      const answers = parQQuestions.map((_, index) => data.get(`answer-${index}`));
      if (answers.some((answer) => answer !== 'yes' && answer !== 'no')) return null;
      return { parQ: { version: '2023', answers: answers.map((answer) => answer === 'yes') } };
    }
    case 'effort':
      return { effortActivityId: textValue(data.get('activity')) };
  }
}

export function ProfileForm({
  kind,
  initialValues,
  proposedRace,
  busy,
  save,
  distances,
  onDirty,
}: {
  kind: ProfileFormKind;
  initialValues?: SavedForms;
  proposedRace?: Partial<ProposedRace>;
  busy: boolean;
  save: SaveProfile;
  distances?: readonly { distanceM: number; label: string }[];
  onDirty?: () => void;
}) {
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const dateError = error === raceDateError;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setSaved(false);
    const patch = readForm(kind, new FormData(event.currentTarget));
    if (!patch) {
      setError(
        kind === 'pain' ? 'Mỗi vị trí đau cần một tên riêng.' : 'Hãy trả lời đủ bảy câu hỏi.',
      );
      return;
    }
    const parsed = ProfilePatchSchema.safeParse(patch);
    if (!parsed.success) {
      setError(
        kind === 'availability'
          ? 'Chọn ngày chạy dài trong lịch rảnh và kiểm tra số phút.'
          : 'Hãy kiểm tra các giá trị vừa nhập.',
      );
      return;
    }
    if (parsed.data.race && raceDateHasPassed(parsed.data.race.date)) {
      setError(raceDateError);
      return;
    }
    setError('');
    const failure = await save(parsed.data);
    if (failure) setError(failure);
    else setSaved(true);
  }

  return (
    <form
      className="flex min-w-0 flex-col gap-3"
      onSubmit={(event) => void submit(event)}
      onChange={(event) => {
        onDirty?.();
        setSaved(false);
        const date = kind === 'race' && event.currentTarget.elements.namedItem('date');
        setError(
          date instanceof HTMLInputElement && raceDateHasPassed(date.value) ? raceDateError : '',
        );
      }}
    >
      <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        {fields(kind, initialValues, proposedRace, dateError, distances)}
      </fieldset>
      <Button type="submit" variant="secondary" disabled={busy}>
        {kind === 'effort' ? 'Xác nhận buổi hết sức' : 'Lưu xác nhận'}
      </Button>
      <div aria-live="polite" className="-mt-3">
        {error && !dateError && <p className="mt-2 mb-0 text-sm font-semibold text-err">{error}</p>}
        {saved && <p className="mt-2 mb-0 text-sm font-semibold text-good">Đã lưu.</p>}
      </div>
    </form>
  );
}
