import {
  ProfilePatchSchema,
  RaceCourseSchema,
  type ProfilePatch,
  type ProfilePlanData,
  type RaceCourse,
} from '@run-planner/contracts';
import {
  Button,
  ChipGroup,
  DateField,
  DurationField,
  Field,
  IconCalendar,
  ListGroup,
  Segmented,
  SelectField,
  TimeField,
  formatNumberVi,
} from '@run-planner/ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { raceCourses } from '../../lib/race-format';
import { vietnamDate } from '../../lib/vietnam-date';

/** Mốc tự khai chỉ dùng được trong 6 tuần (spec §1.3, BENCHMARK_RULES.maxAgeDays = 42), T68. */
function selfResultEarliest(): string {
  return vietnamDate(new Date(Date.now() - 41 * 86_400_000));
}

export type ProfileFormKind =
  | 'race'
  | 'availability'
  | 'gym'
  | 'pain'
  | 'injury'
  | 'par_q'
  | 'effort'
  | 'self_history'
  | 'self_result';
type SaveProfile = (patch: ProfilePatch) => Promise<string | undefined>;
type SavedForms = ProfilePlanData['saved'];
type ProposedRace = Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>;

const raceDateError = 'Ngày race phải sau hôm nay.';
const weekdays = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const dayNumbers = weekdays.map((_, index) => index + 1);
const dayChipLayout = '[&_label>span]:px-0 [&>div]:gap-1 min-[391px]:[&>div]:gap-1.5';
const dayOptions = weekdays.map((day, index) => ({
  label: (
    <>
      <span className="sr-only">{day}</span>
      <span aria-hidden="true">{index === 6 ? 'CN' : `T${index + 2}`}</span>
    </>
  ),
  value: String(index + 1),
}));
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
  onEdit,
  insideSheet,
}: {
  race?: Partial<NonNullable<ProfilePatch['race']>>;
  dateError: boolean;
  distances?: readonly { distanceM: number; label: string }[];
  onEdit: () => void;
  insideSheet?: boolean;
}) {
  const [date, setDate] = useState(race?.date ?? '');
  const [time, setTime] = useState(race?.startTime ?? '');
  const [course, setCourse] = useState<RaceCourse>(race?.course ?? 'unknown');
  const now = new Date();
  const tomorrow = vietnamDate(new Date(now.getTime() + 86_400_000));
  return (
    <>
      {distances ? (
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="sr-only">Cự ly race</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {distances.map(({ distanceM, label }) => (
              <label key={distanceM} className="relative cursor-pointer">
                <input
                  type="radio"
                  name="distance"
                  value={distanceM / 1000}
                  required
                  defaultChecked={race?.distanceM === distanceM}
                  className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute end-4 top-3 hidden font-bold text-on-tint peer-checked:block"
                >
                  ✓
                </span>
                <span className="pointer-events-none grid min-h-[104px] content-center gap-1 rounded-[18px] border border-hairline bg-card p-4 text-headline font-semibold peer-checked:border-cobalt peer-checked:bg-cobalt peer-checked:text-on-tint peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cobalt">
                  <IconCalendar size={20} />
                  <span>{label}</span>
                  <span aria-hidden="true" className="text-footnote font-normal">
                    {formatNumberVi(distanceM / 1000, 1)} km
                  </span>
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
      {distances && <h3 className="mb-0 mt-2 text-title-3 font-semibold">Ngày race</h3>}
      <div className="divide-y divide-hairline rounded-2xl bg-card">
        <DateField
          label="Ngày race"
          appearance="row"
          value={date}
          today={vietnamDate(now)}
          min={tomorrow}
          insideSheet={insideSheet}
          note={
            <p className="m-0 rounded-xl bg-subtle p-3 text-footnote text-ink-2">
              Chọn một ngày sau hôm nay. Dùng phím mũi tên để chuyển ngày và Enter để chọn.
            </p>
          }
          onChange={(value) => {
            setDate(value);
            onEdit();
          }}
        />
        <TimeField
          appearance="row"
          value={time}
          onChange={(value) => {
            setTime(value);
            onEdit();
          }}
        />
      </div>
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="startTime" value={time} />
      {dateError && (
        <p role="alert" className="m-0 text-footnote text-err">
          {raceDateError}
        </p>
      )}
      <ChipGroup
        label="Độ dốc đường đua"
        name="course"
        options={raceCourses}
        value={course}
        onChange={(value) => {
          setCourse(RaceCourseSchema.parse(value));
          onEdit();
        }}
      />
      <Field
        label="Tổng leo dốc (m)"
        name="elevation"
        type="number"
        min="0"
        max="100000"
        step="any"
        hint="Không bắt buộc. Xem mục Elevation gain trên trang giải. Không rõ thì để trống."
        defaultValue={race?.elevationGainM}
      />
    </>
  );
}

function AvailabilityFields({
  saved,
  onEdit,
}: {
  saved?: SavedForms['availability'];
  onEdit: () => void;
}) {
  const [minutes, setMinutes] = useState<Partial<Record<number, number>>>(() =>
    Object.fromEntries(saved?.days.map(({ weekday, maxMinutes }) => [weekday, maxMinutes]) ?? []),
  );
  const [selected, setSelected] = useState(saved?.days.map(({ weekday }) => String(weekday)) ?? []);
  const [longRun, setLongRun] = useState(String(saved?.longRunWeekday ?? ''));
  return (
    <>
      <ChipGroup
        label="Ngày chạy"
        hideLabel
        multiple
        options={dayOptions}
        value={selected}
        className={dayChipLayout}
        onChange={(days) => {
          setSelected(days);
          if (!days.includes(longRun)) setLongRun('');
          onEdit();
        }}
      />
      {selected.length > 0 && (
        <>
          <h3 className="m-0 text-headline">Thời gian tối đa mỗi buổi</h3>
          <ListGroup>
            {dayNumbers
              .filter((day) => selected.includes(String(day)))
              .map((day) => (
                <li key={day} className="border-b border-hairline last:border-0">
                  <DurationField
                    label={weekdays[day - 1]}
                    appearance="row"
                    min={1}
                    max={maxMinutes}
                    value={minutes[day] ?? ''}
                    onChange={(value) => {
                      setMinutes((previous) => ({ ...previous, [day]: value }));
                      onEdit();
                    }}
                  />
                  <input type="hidden" name={`day-${day}`} value={minutes[day] ?? ''} />
                </li>
              ))}
          </ListGroup>
        </>
      )}
      <SelectField
        label="Ngày chạy dài"
        name="longRunWeekday"
        value={longRun}
        onChange={(event) => setLongRun(event.currentTarget.value)}
        required
      >
        <option value="" disabled>
          Chọn ngày
        </option>
        {weekdays.map(
          (day, index) =>
            selected.includes(String(index + 1)) && (
              <option value={index + 1} key={day}>
                {day}
              </option>
            ),
        )}
      </SelectField>
    </>
  );
}

function GymFields({ saved, onEdit }: { saved?: SavedForms['gym']; onEdit: () => void }) {
  const [legs, setLegs] = useState(saved?.legWeekdays.map(String) ?? []);
  const [upper, setUpper] = useState(saved?.upperWeekdays.map(String) ?? []);
  const [gym, setGym] = useState(legs.length > 0 || upper.length > 0);
  return (
    <>
      <Segmented
        label="Bạn có tập gym không?"
        hideLabel
        name="gym-choice"
        value={gym ? 'yes' : 'no'}
        options={[
          { value: 'no', label: 'Không tập' },
          { value: 'yes', label: 'Có tập' },
        ]}
        onChange={(value) => {
          setGym(value === 'yes');
          onEdit();
        }}
      />
      {gym &&
        [
          { name: 'legs', title: 'Tập chân', selected: legs, update: setLegs },
          { name: 'upper', title: 'Tập thân trên', selected: upper, update: setUpper },
        ].map(({ name, title, selected, update }) => (
          <ChipGroup
            key={name}
            name={name}
            label={title}
            className={`${dayChipLayout} [&_label>input:checked+span]:bg-gym!`}
            multiple
            options={dayOptions}
            value={selected}
            onChange={(days) => {
              update(days);
              onEdit();
            }}
          />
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

// Cự ly cho phép tự khai kết quả gần đây (T59), khớp `SelfRecentResultSchema`.
const selfResultDistances = [
  { value: '3000', label: '3 km' },
  { value: '5000', label: '5 km' },
  { value: '10000', label: '10 km' },
  { value: '15000', label: '15 km' },
  { value: '21097.5', label: 'Half marathon' },
  { value: '42195', label: 'Marathon' },
];

function SelfHistoryFields({ saved }: { saved?: SavedForms['selfHistory'] }) {
  return (
    <>
      <p className="m-0 rounded-xl bg-subtle p-3 text-footnote text-ink-2">
        Ước lượng 4 tuần gần đây. Chưa có đồng hồ thì nhập theo trí nhớ, app dùng trong 28 ngày.
      </p>
      <Field
        label="Km mỗi tuần"
        name="weeklyKm"
        type="number"
        inputMode="decimal"
        min="0"
        max="250"
        step="any"
        required
        defaultValue={saved?.weeklyKm}
      />
      <Field
        label="Số buổi chạy mỗi tuần"
        name="weeklyRunCount"
        type="number"
        inputMode="numeric"
        min="0"
        max="14"
        step="1"
        required
        defaultValue={saved?.weeklyRunCount}
      />
      <Field
        label="Buổi dài nhất (km)"
        name="longestRunKm"
        type="number"
        inputMode="decimal"
        min="0"
        max="100"
        step="any"
        required
        defaultValue={saved?.longestRunKm}
      />
    </>
  );
}

function SelfResultFields({ saved }: { saved?: SavedForms['selfResult'] }) {
  const yesNo = [
    { value: 'yes', label: 'Có' },
    { value: 'no', label: 'Không' },
  ] as const;
  return (
    <>
      <p className="m-0 rounded-xl bg-subtle p-3 text-footnote text-ink-2">
        Một lần chạy từ 3 km trở lên trong 6 tuần gần đây. Không có thì bỏ qua: plan sẽ chạy nhẹ
        tuần đầu và xếp buổi test ở tuần 2.
      </p>
      <SelectField
        label="Cự ly"
        name="resultDistance"
        defaultValue={String(saved?.distanceM ?? 5000)}
      >
        {selfResultDistances.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <div className="grid grid-cols-3 gap-2">
        <Field
          label="Giờ"
          name="resultHours"
          type="number"
          inputMode="numeric"
          min="0"
          max="8"
          defaultValue={saved ? Math.floor(saved.timeS / 3600) : 0}
        />
        <Field
          label="Phút"
          name="resultMinutes"
          type="number"
          inputMode="numeric"
          min="0"
          max="59"
          required
          defaultValue={saved ? Math.floor((saved.timeS % 3600) / 60) : undefined}
        />
        <Field
          label="Giây"
          name="resultSeconds"
          type="number"
          inputMode="numeric"
          min="0"
          max="59"
          defaultValue={saved ? saved.timeS % 60 : 0}
        />
      </div>
      <Field
        label="Ngày chạy"
        name="resultDate"
        type="date"
        required
        min={selfResultEarliest()}
        max={vietnamDate(new Date())}
        defaultValue={saved?.date ?? vietnamDate(new Date())}
      />
      <SelectField
        label="Bạn đã chạy hết sức?"
        name="allOut"
        required
        defaultValue={saved ? (saved.allOut ? 'yes' : 'no') : ''}
      >
        <option value="" disabled>
          Chọn
        </option>
        {yesNo.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Đường gần như phẳng?"
        name="flat"
        required
        defaultValue={saved ? (saved.flat ? 'yes' : 'no') : ''}
      >
        <option value="" disabled>
          Chọn
        </option>
        {yesNo.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <p className="m-0 text-footnote text-ink-2">
        Có câu trả lời “Không” thì app chưa dùng kết quả này làm mốc.
      </p>
    </>
  );
}

function fields(
  kind: ProfileFormKind,
  initialValues: SavedForms | undefined,
  proposedRace: Partial<ProposedRace> | undefined,
  dateError: boolean,
  onEdit: () => void,
  distances?: readonly { distanceM: number; label: string }[],
  insideSheet?: boolean,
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
          onEdit={onEdit}
          insideSheet={insideSheet}
        />
      );
    case 'availability':
      return <AvailabilityFields saved={initialValues?.availability} onEdit={onEdit} />;
    case 'gym':
      return <GymFields saved={initialValues?.gym} onEdit={onEdit} />;
    case 'pain':
    case 'injury':
      return <HealthEntries kind={kind} />;
    case 'par_q':
      return <ParQFields saved={initialValues?.parQ} />;
    case 'self_history':
      return <SelfHistoryFields saved={initialValues?.selfHistory} />;
    case 'self_result':
      return <SelfResultFields saved={initialValues?.selfResult} />;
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

/** Ô số bỏ trống thì không gửi trường đó (thay vì gửi 0). */
function optionalNumber<K extends string>(key: K, value: FormDataEntryValue | null) {
  const text = textValue(value);
  return text === '' ? {} : ({ [key]: Number(text) } as Record<K, number>);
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
          ...optionalNumber('elevationGainM', data.get('elevation')),
          course: textValue(data.get('course')) || undefined,
        },
      };
    case 'availability':
      return {
        availability: {
          days: dayNumbers.flatMap((weekday) => {
            const value = data.get(`day-${weekday}`);
            return value === null ? [] : [{ weekday, maxMinutes: Number(value) }];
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
    case 'self_history':
      return {
        selfHistory: {
          weeklyKm: Number(textValue(data.get('weeklyKm'))),
          weeklyRunCount: Number(textValue(data.get('weeklyRunCount'))),
          longestRunKm: Number(textValue(data.get('longestRunKm'))),
        },
      };
    case 'self_result': {
      const part = (key: string) => Number(textValue(data.get(key)) || 0);
      return {
        selfResult: {
          date: textValue(data.get('resultDate')),
          distanceM: Number(data.get('resultDistance')),
          timeS: part('resultHours') * 3600 + part('resultMinutes') * 60 + part('resultSeconds'),
          allOut: data.get('allOut') === 'yes',
          flat: data.get('flat') === 'yes',
        },
      };
    }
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
  formId,
  insideSheet,
  children,
}: {
  kind: ProfileFormKind;
  initialValues?: SavedForms;
  proposedRace?: Partial<ProposedRace>;
  busy: boolean;
  save: SaveProfile;
  distances?: readonly { distanceM: number; label: string }[];
  onDirty?: () => void;
  formId?: string;
  insideSheet?: boolean;
  children?: ReactNode;
}) {
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const dateError = error === raceDateError;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setSaved(false);
    const values = new FormData(event.currentTarget);
    if (
      kind === 'gym' &&
      values.get('gym-choice') === 'yes' &&
      !values.has('legs') &&
      !values.has('upper')
    ) {
      setError('Hãy chọn ít nhất một ngày tập gym.');
      return;
    }
    const patch = readForm(kind, values);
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
    if (parsed.data.selfResult && parsed.data.selfResult.date < selfResultEarliest()) {
      setError('Chỉ nhận kết quả trong 6 tuần gần đây. Không có thì bỏ qua mục này.');
      return;
    }
    if (parsed.data.race && parsed.data.race.date <= vietnamDate(new Date())) {
      setError(raceDateError);
      return;
    }
    setError('');
    const failure = await save(parsed.data);
    if (failure) setError(failure);
    else setSaved(true);
  }

  function edit() {
    onDirty?.();
    setSaved(false);
    setError('');
  }

  return (
    <form
      method="post"
      id={formId}
      className="flex min-w-0 flex-col gap-3"
      onSubmit={(event) => void submit(event)}
      onChange={(event) => {
        if (event.currentTarget.contains(event.target)) edit();
      }}
    >
      <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        {fields(kind, initialValues, proposedRace, dateError, edit, distances, insideSheet)}
        {children}
      </fieldset>
      {!formId && (
        <Button type="submit" variant="secondary" disabled={busy}>
          {kind === 'effort' ? 'Xác nhận buổi hết sức' : 'Lưu xác nhận'}
        </Button>
      )}
      <div aria-live="polite" className="-mt-3">
        {error && !dateError && <p className="mt-2 mb-0 text-sm font-semibold text-err">{error}</p>}
        {saved && kind !== 'pain' && (
          <p className="mt-2 mb-0 text-sm font-semibold text-good">Đã lưu.</p>
        )}
      </div>
    </form>
  );
}
