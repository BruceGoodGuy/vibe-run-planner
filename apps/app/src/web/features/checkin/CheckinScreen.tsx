import {
  PAIN_LOCATIONS,
  type CheckinSaved,
  type CheckinView,
  type PainLocation,
  type ShoeWear,
} from '@run-planner/contracts';
import {
  Button,
  Card,
  ChipGroup,
  Field,
  InfoNote,
  SelectField,
  Sheet,
  Spinner,
  StickyActionBar,
  SourceTag,
  StickyHeader,
  cn,
} from '@run-planner/ui';
import { useEffect, useId, useRef, useState, type MouseEventHandler } from 'react';
import { activityHref } from '../activity';
import { checkinApi } from './api';
import { enqueueCheckin } from './checkin-queue';
import {
  activityContext,
  painLabels,
  rpeText,
  shoeOption,
  shoeText,
  parseViNumber,
  shortDay,
} from './checkin-text';

const DEFAULT_REPLACE_KM = 700;

const NO_PAIN = 'none';
const painOptions = [
  { value: NO_PAIN, label: 'Không đau' },
  ...PAIN_LOCATIONS.map((value) => ({ value, label: painLabels[value] })),
];

export interface CheckinScreenProps {
  /** Chủ phiên: gắn vào check-in chờ gửi khi mất mạng. */
  readonly userId: string;
  readonly activityId: string;
  readonly navigate: (href: string) => void;
  readonly onLink: MouseEventHandler<HTMLAnchorElement>;
}

/** Màn `MCheckin`: RPE, chỗ đau, giày và ghi chú sau buổi chạy (T22). */
export function CheckinScreen({ userId, activityId, navigate, onLink }: CheckinScreenProps) {
  const [view, setView] = useState<CheckinView>();
  const [loadError, setLoadError] = useState<string>();
  const [rpe, setRpe] = useState<number | null>(null);
  const [pain, setPain] = useState<PainLocation[]>([]);
  const [shoeId, setShoeId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [saved, setSaved] = useState<CheckinSaved>();
  const clientId = useRef(crypto.randomUUID());
  const noteId = useId();
  const rpeLabelId = useId();

  useEffect(() => {
    const controller = new AbortController();
    void checkinApi.view(activityId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.error !== undefined) return setLoadError(result.error);
      setView(result.data);
      // RPE không chọn sẵn (spec §11.2); giữ chỗ đau, giày và ghi chú đã lưu.
      const last = result.data.checkin;
      if (last) {
        setPain(last.pain);
        setNote(last.note);
      }
      // Lần trước chọn "Không ghi giày" thì giữ nguyên; chưa check-in thì chọn đôi mới nhất.
      setShoeId(last ? last.shoeId : (result.data.shoes.at(-1)?.id ?? null));
    });
    return () => controller.abort();
  }, [activityId]);

  const shoe = view?.shoes.find(({ id }) => id === shoeId);

  async function save() {
    if (rpe === null || saving) return;
    setSaving(true);
    setStatus('Đang lưu…');
    const body = { clientId: clientId.current, rpe, pain, shoeId, note };
    const result = await checkinApi.save(activityId, body);
    if (result.offline) {
      // Mất mạng: lưu vào hàng đợi trên máy, tự gửi khi có mạng hoặc khi mở lại app.
      const queued = await enqueueCheckin(userId, activityId, body, new Date()).then(
        () => true,
        () => false,
      );
      setSaving(false);
      if (!queued) return setStatus(result.error);
      clientId.current = crypto.randomUUID();
      return setStatus('Chưa có mạng. Đã lưu check-in trên máy, sẽ tự gửi khi có mạng.');
    }
    setSaving(false);
    if (result.error !== undefined) return setStatus(result.error);
    clientId.current = crypto.randomUUID();
    setSaved(result.data);
    setStatus('Đã lưu check-in.');
  }

  function addShoe(created: ShoeWear) {
    setView((current) => current && { ...current, shoes: [...current.shoes, created] });
    setShoeId(created.id);
  }

  const header = <StickyHeader backHref="/" backLabel="Hôm nay" onBackClick={onLink} />;

  if (!view)
    return (
      <>
        {header}
        <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-4 py-6">
          {loadError ? (
            <InfoNote tone="warn" title="Không mở được buổi chạy">
              {loadError}
            </InfoNote>
          ) : (
            <div role="status" className="flex items-center gap-2 text-ink-2">
              <Spinner /> Đang tải buổi chạy…
            </div>
          )}
        </main>
      </>
    );

  if (saved)
    return (
      <>
        {header}
        <CheckinDone saved={saved} activityId={activityId} navigate={navigate} onLink={onLink} />
      </>
    );

  return (
    <>
      {header}
      <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-4 pt-4 pb-6 min-[900px]:max-w-[720px]">
        <div>
          <p className="m-0 flex flex-wrap items-center gap-2 text-subhead text-ink-2">
            {activityContext(view.activity)} <SourceTag source="garmin" />
          </p>
          <h1 className="m-0 mt-1 text-large-title font-bold">Buổi chạy thế nào?</h1>
        </div>
        <fieldset
          disabled={saving}
          aria-label="Check-in"
          className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
        >
          <Card as="div">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id={rpeLabelId} className="m-0 text-headline font-semibold">
                Mức gắng sức (RPE)
              </h2>
              <span className="text-body font-semibold tabular-nums" aria-live="polite">
                {rpeText(rpe)}
              </span>
            </div>
            <div role="group" aria-labelledby={rpeLabelId} className="grid grid-cols-5 gap-2">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={rpe === n}
                  aria-label={`RPE ${rpeText(n)}`}
                  onClick={() => setRpe(n)}
                  className={cn(
                    'min-h-12 cursor-pointer rounded-xl text-base font-bold',
                    rpe === n
                      ? 'border-0 bg-cobalt text-on-tint'
                      : 'border border-hairline bg-card text-ink',
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="m-0 flex justify-between text-caption text-ink-2">
              <span>1 rất nhẹ</span>
              <span>10 hết sức</span>
            </p>
          </Card>

          <Card as="div">
            <ChipGroup
              label="Cơ thể"
              multiple
              value={pain.length ? pain : [NO_PAIN]}
              options={painOptions}
              onChange={(next) => {
                const shown: string[] = pain.length ? pain : [NO_PAIN];
                const added = next.find((value) => !shown.includes(value));
                setPain(
                  added === NO_PAIN
                    ? []
                    : (next.filter((value) => value !== NO_PAIN) as PainLocation[]),
                );
              }}
            />
            <p className="m-0 text-footnote text-ink-2">
              Ghi chỗ đau 2 buổi liên tiếp thì app đề xuất đổi bài nặng sắp tới thành chạy nhẹ, chờ
              bạn duyệt. Đau kéo dài trên 3 ngày nên đi khám.
            </p>
          </Card>

          <Card as="div">
            <h2 className="m-0 text-headline font-semibold">Giày</h2>
            {view.shoes.length > 0 && (
              <>
                <SelectField
                  label="Đôi đã chạy"
                  value={shoeId ?? ''}
                  onChange={(event) => setShoeId(event.currentTarget.value || null)}
                >
                  <option value="">Không ghi giày</option>
                  {view.shoes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {shoeOption(item)}
                    </option>
                  ))}
                </SelectField>
                {shoe && (
                  <p
                    className={cn(
                      'm-0 flex flex-wrap items-center gap-2 text-footnote',
                      shoe.warn ? 'text-warn' : 'text-ink-2',
                    )}
                  >
                    {shoeText(shoe)} <SourceTag source="rule" detail="mốc thay" />
                  </p>
                )}
              </>
            )}
            <AddShoe onAdded={addShoe} />
          </Card>

          <Card as="div">
            <label htmlFor={noteId} className="text-headline font-semibold">
              Ghi chú
            </label>
            <textarea
              id={noteId}
              value={note}
              maxLength={500}
              rows={3}
              onChange={(event) => setNote(event.currentTarget.value)}
              className="box-border w-full min-w-0 resize-y rounded-xl border border-input-border bg-card px-3 py-3 text-body text-ink"
            />
          </Card>
        </fieldset>
      </main>
      <StickyActionBar>
        <p role="status" className="m-0 grow text-footnote text-ink-2 empty:hidden">
          {status}
        </p>
        <Button disabled={rpe === null || saving} onClick={() => void save()}>
          {rpe === null ? 'Chọn RPE để lưu' : 'Lưu'}
        </Button>
      </StickyActionBar>
    </>
  );
}

function CheckinDone({
  saved,
  activityId,
  navigate,
  onLink,
}: {
  readonly saved: CheckinSaved;
  readonly activityId: string;
  readonly onLink: MouseEventHandler<HTMLAnchorElement>;
  readonly navigate: (href: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-4 pt-4 pb-6 min-[900px]:max-w-[720px]">
      <h1 ref={heading} tabIndex={-1} className="m-0 text-large-title font-bold outline-none">
        Đã lưu check-in
      </h1>
      <Card as="div">
        {saved.load.recomputed && saved.load.sessionRpe !== null ? (
          <p className="m-0 flex flex-wrap items-center gap-2 text-body">
            Tải buổi tập (RPE × phút): {Math.round(saved.load.sessionRpe)}.{' '}
            <SourceTag source="app" />
          </p>
        ) : (
          <p className="m-0 text-body">
            Chưa tính lại được tải buổi tập. App sẽ tính lại ở lần đồng bộ sau.
          </p>
        )}
        {saved.shoe && (
          <p
            className={cn(
              'm-0 flex flex-wrap items-center gap-2 text-body',
              saved.shoe.warn ? 'text-warn' : 'text-ink-2',
            )}
          >
            {shoeText(saved.shoe)} <SourceTag source="rule" detail="mốc thay" />
          </p>
        )}
      </Card>
      {saved.painStreak.length > 0 && (
        <InfoNote tone="warn" title="Đau 2 buổi liên tiếp">
          {saved.painStreak.map((place) => painLabels[place]).join(', ')}.{' '}
          {saved.proposal
            ? `App đã tạo đề xuất đổi bài nặng ngày ${shortDay(saved.proposal.date)} thành chạy nhẹ. Đề xuất chờ bạn duyệt, chưa áp dụng.`
            : 'Đã có đề xuất đang chờ duyệt, hoặc 7 ngày tới không có bài nặng.'}{' '}
          Đau kéo dài trên 3 ngày nên đi khám.
        </InfoNote>
      )}
      <Button href={activityHref(activityId)} variant="secondary" fullWidth onClick={onLink}>
        Xem đánh giá buổi chạy
      </Button>
      <StickyActionBar>
        <Button fullWidth onClick={() => navigate('/')}>
          Về Hôm nay
        </Button>
      </StickyActionBar>
    </main>
  );
}

function AddShoe({ onAdded }: { readonly onAdded: (shoe: ShoeWear) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [initialKm, setInitialKm] = useState('0');
  const [replaceKm, setReplaceKm] = useState(String(DEFAULT_REPLACE_KM));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const initial = parseViNumber(initialKm);
  const replace = parseViNumber(replaceKm);
  const valid =
    name.trim().length > 0 &&
    Number.isFinite(initial) &&
    initial >= 0 &&
    initial <= 5000 &&
    Number.isFinite(replace) &&
    replace >= 100 &&
    replace <= 3000;

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    const result = await checkinApi.createShoe({
      name: name.trim(),
      initialDistanceM: Math.round(initial * 1000),
      // Giữ mốc mặc định thì để trống, để đổi mặc định sau này áp cho cả đôi này.
      ...(replace === DEFAULT_REPLACE_KM ? {} : { replaceAtM: Math.round(replace * 1000) }),
    });
    setBusy(false);
    if (result.error !== undefined) return setError(result.error);
    onAdded(result.data);
    setName('');
    setInitialKm('0');
    setError(undefined);
    setOpen(false);
  }

  return (
    <Sheet
      title="Thêm giày"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="secondary" className="self-start">
          Thêm giày
        </Button>
      }
      footer={
        <Button disabled={!valid || busy} onClick={() => void submit()} fullWidth>
          Lưu giày
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Field
          label="Tên giày"
          value={name}
          maxLength={60}
          autoComplete="off"
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <Field
          label="Đã chạy trước đó (km)"
          inputMode="decimal"
          value={initialKm}
          error={
            !(Number.isFinite(initial) && initial >= 0 && initial <= 5000) &&
            'Nhập số km từ 0 đến 5.000, ví dụ 120 hoặc 120,5.'
          }
          onChange={(event) => setInitialKm(event.currentTarget.value)}
        />
        <Field
          label="Mốc thay giày (km)"
          inputMode="numeric"
          value={replaceKm}
          hint="Mặc định 700 km (quy tắc app). Từ 100 đến 3.000 km."
          error={
            !(Number.isFinite(replace) && replace >= 100 && replace <= 3000) &&
            'Nhập mốc từ 100 đến 3.000 km.'
          }
          onChange={(event) => setReplaceKm(event.currentTarget.value)}
        />
        {error && (
          <p role="alert" className="m-0 text-footnote text-err">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
