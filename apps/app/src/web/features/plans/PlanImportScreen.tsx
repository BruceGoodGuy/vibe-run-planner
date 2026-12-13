import {
  PLAN_IMPORT_MAX_BYTES,
  PlanImportV1Schema,
  planImportJsonSchema,
  type PlanPreview,
  type ProfilePatch,
} from '@run-planner/contracts';
import {
  Button,
  Card,
  IconArrowRight,
  IconInfo,
  ListGroup,
  ListRow,
  SourceTag,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useRef, useState } from 'react';
import { plansApi } from './api';
import { formatWeekKm } from './format';
import { IMPORT_PROMPT, importIssueLocation, readImportText } from './import-format';
import { PlanCheckResult } from './PlanCheckScreen';
import { PlanLayout, type PlanNavigation } from './PlanLayout';
import { PlanWarnings } from './PlanWarnings';

type Preview = Extract<PlanPreview, { kind: 'import' }>;
type Failure = NonNullable<Awaited<ReturnType<typeof plansApi.previewImport>>['error']>;
type Feedback = { area: 'file' | 'clipboard' | 'prompt'; message: string };
const importLimit = `${formatNumberVi(PLAN_IMPORT_MAX_BYTES / 1024)} KiB`;
const tooLarge = `JSON vượt quá ${importLimit}.`;
const fileSteps = [
  ['App đọc file', 'Kiểm tra định dạng, ngày và các trường của bài tập.'],
  ['So với dữ liệu của bạn', 'Hiện các quy tắc và cảnh báo của plan.'],
  ['Bạn xem lại rồi lưu', 'Plan chỉ được lưu khi bạn bấm Lưu thành bản nháp.'],
];

function downloadSchema() {
  const blob = new Blob([JSON.stringify(planImportJsonSchema(), null, 2)], {
    type: 'application/schema+json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'runplanner.plan.v1.schema.json';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PlanImportScreen({
  attemptId,
  draftId,
  onWizard,
  onCrazy,
  onLink,
  navigate,
}: PlanNavigation & {
  attemptId: string;
  draftId?: string;
  onWizard: () => void;
  onCrazy: (race: Pick<NonNullable<ProfilePatch['race']>, 'date' | 'distanceM'>) => void;
}) {
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<Feedback>();
  const [failure, setFailure] = useState<Failure>();
  const [preview, setPreview] = useState<{ text: string; data: Preview; key: string }>();
  const [busy, setBusy] = useState<'reading' | 'checking' | 'saving'>();
  const [loading, setLoading] = useState(Boolean(draftId));
  const generation = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const usablePreview = preview?.text === text ? preview : undefined;
  const saving = busy === 'saving';

  useEffect(() => {
    const controller = new AbortController();
    if (draftId) {
      void plansApi.get(draftId, controller.signal).then((response) => {
        if (controller.signal.aborted) return;
        setLoading(false);
        if (response.data?.kind === 'import') {
          setText(JSON.stringify(response.data.request, null, 2));
        } else {
          setFailure(
            response.error ?? {
              code: 'invalid_import',
              message: 'Không đọc được bản nháp import.',
            },
          );
        }
      });
    }
    return () => {
      controller.abort();
      generation.current += 1;
    };
  }, [draftId]);

  function resetPreview() {
    generation.current += 1;
    setPreview(undefined);
    setFailure(undefined);
    setFeedback(undefined);
    setBusy(undefined);
    return generation.current;
  }

  function edit(value: string) {
    resetPreview();
    setText(value);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(IMPORT_PROMPT);
      setFeedback({ area: 'prompt', message: 'Đã sao chép prompt mẫu.' });
    } catch {
      setFeedback({
        area: 'prompt',
        message: 'Không sao chép được. Hãy kiểm tra quyền truy cập clipboard.',
      });
    }
  }

  async function loadText(read: () => Promise<string>, error: Feedback) {
    const request = resetPreview();
    setBusy('reading');
    try {
      const value = await read();
      if (generation.current === request) setText(value);
    } catch {
      if (generation.current === request) setFeedback(error);
    } finally {
      if (generation.current === request) setBusy(undefined);
    }
  }

  function loadFile(file: File) {
    if (file.size > PLAN_IMPORT_MAX_BYTES) {
      resetPreview();
      setFeedback({ area: 'file', message: tooLarge });
      return;
    }
    void loadText(
      async () => new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
      { area: 'file', message: 'Không đọc được tệp JSON mã hoá UTF-8.' },
    );
  }

  async function check() {
    const request = resetPreview();
    if (new TextEncoder().encode(text).byteLength > PLAN_IMPORT_MAX_BYTES) {
      setFeedback({ area: 'clipboard', message: tooLarge });
      return;
    }
    setBusy('checking');
    const response = await plansApi.previewImport(text, attemptId);
    if (generation.current !== request) return;
    setBusy(undefined);
    if (response.data?.kind === 'import') {
      setPreview({ data: response.data, text, key: crypto.randomUUID() });
    } else {
      setFailure(response.error);
    }
  }

  async function save() {
    if (busy || !usablePreview?.data.check.approvable) return;
    const request = generation.current;
    setBusy('saving');
    setFailure(undefined);
    const response = await plansApi.saveImport(
      text,
      usablePreview.data.revision,
      usablePreview.key,
      attemptId,
    );
    if (generation.current !== request) return;
    if (response.data) {
      navigate(`/plans/${response.data.id}`);
    } else {
      setBusy(undefined);
      setFailure(response.error);
      if (response.error.code !== 'network') setPreview(undefined);
    }
  }

  const document = failure?.issues || failure?.suggestion ? readImportText(text) : null;
  const canSave = !busy && !!usablePreview?.data.check.approvable;

  return (
    <PlanLayout
      title="Nhập plan"
      back={
        draftId
          ? { href: `/plans/${draftId}`, label: 'Bản nháp' }
          : { href: '/plans', label: 'Plan' }
      }
      onLink={onLink}
    >
      <div className="grid min-w-0 items-start gap-6 min-[900px]:grid-cols-[minmax(0,720fr)_minmax(0,368fr)]">
        <div className="grid min-w-0 gap-6">
          <section className="grid gap-3" aria-labelledby="import-file-heading">
            <h2 id="import-file-heading" className="m-0 text-title-1 font-bold">
              Nhập plan có sẵn
            </h2>
            <p className="m-0 text-subhead text-ink-2">
              Từ file của huấn luyện viên hoặc plan bạn đã tự làm.
            </p>
            <div className="grid justify-items-center gap-2 rounded-[18px] border border-dashed border-cobalt bg-card p-6 text-center">
              <span
                aria-hidden="true"
                className="mb-1 grid size-14 place-items-center rounded-full bg-data-50 text-cobalt"
              >
                <IconArrowRight className="-rotate-90" size={26} />
              </span>
              <h3 className="m-0 text-headline font-semibold">Chọn file plan</h3>
              <p className="m-0 text-footnote text-ink-2">
                JSON từ Run Planner. Tối đa {importLimit}.
              </p>
              <input
                aria-label="Tệp JSON"
                type="file"
                accept=".json,application/json"
                hidden
                ref={fileInput}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) loadFile(file);
                }}
              />
              <Button
                variant="tinted"
                disabled={loading || saving}
                onClick={() => fileInput.current?.click()}
              >
                Chọn file
              </Button>
            </div>
            <p role="status" className="m-0 text-sm text-ink-2 empty:hidden">
              {feedback?.area === 'file' && feedback.message}
            </p>
          </section>
          <section className="grid gap-3" aria-labelledby="import-steps">
            <h3 id="import-steps" className="m-0 px-1 text-title-3 font-semibold">
              Sau khi chọn file
            </h3>
            <ListGroup>
              {fileSteps.map(([title, description], index) => (
                <ListRow
                  key={title}
                  title={title}
                  description={description}
                  icon={<span className="text-footnote font-semibold">{index + 1}</span>}
                />
              ))}
            </ListGroup>
          </section>
          <div className="flex gap-3 rounded-[14px] bg-data-50 p-4 text-footnote">
            <IconInfo className="shrink-0 text-cobalt" size={20} />
            <p className="m-0">
              <strong className="block text-subhead">Chưa có file?</strong> Bạn có thể dán JSON trực
              tiếp bên dưới.
            </p>
          </div>
          <Card title="Lấy prompt mẫu">
            <p className="m-0 text-sm text-ink-2">
              Prompt chứa hướng dẫn và ví dụ giả. Prompt không kèm dữ liệu cá nhân hay thể lực của
              bạn.
            </p>
            <div className="grid gap-2 min-[900px]:flex min-[900px]:flex-wrap">
              <Button variant="secondary" onClick={() => void copy()}>
                Sao chép prompt
              </Button>
              <Button variant="secondary" onClick={downloadSchema}>
                Tải schema (.json)
              </Button>
            </div>
            <p role="status" className="m-0 text-sm text-ink-2 empty:hidden">
              {feedback?.area === 'prompt' && feedback.message}
            </p>
          </Card>
          <Card title="Nhập JSON">
            <label htmlFor="import-json" className="font-semibold">
              JSON plan
            </label>
            <textarea
              id="import-json"
              aria-describedby="import-limit"
              className="min-h-40 w-full min-w-0 resize-y rounded-xl border border-input-border bg-card p-3 font-mono text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              rows={8}
              value={text}
              spellCheck={false}
              autoCapitalize="off"
              disabled={loading || saving}
              onChange={(event) => edit(event.currentTarget.value)}
            />
            <p id="import-limit" className="m-0 text-sm text-ink-2">
              Định dạng runplanner.plan/v1 · Tối đa {importLimit} UTF-8
            </p>
            <div className="grid gap-2 min-[900px]:flex min-[900px]:flex-wrap">
              <Button
                variant="secondary"
                disabled={loading || saving}
                onClick={() =>
                  void loadText(() => navigator.clipboard.readText(), {
                    area: 'clipboard',
                    message:
                      'Không đọc được clipboard. Hãy cấp quyền hoặc dán trực tiếp vào ô JSON.',
                  })
                }
              >
                Dán từ clipboard
              </Button>
              <Button disabled={loading || !text.trim() || !!busy} onClick={() => void check()}>
                Kiểm tra
              </Button>
            </div>
            <p role="status" className="m-0 text-sm text-ink-2 empty:hidden">
              {feedback?.area === 'clipboard' && feedback.message}
            </p>
          </Card>
        </div>
        <section className="grid min-w-0 gap-4" aria-labelledby="import-result">
          <Card as="div">
            <h2 id="import-result" className="m-0 text-base font-bold">
              Kết quả kiểm tra
            </h2>
            <div role="status" className="text-sm text-ink-2 empty:hidden">
              {loading
                ? 'Đang tải bản nháp…'
                : busy === 'checking'
                  ? 'Đang kiểm tra…'
                  : saving
                    ? 'Đang lưu bản nháp…'
                    : usablePreview
                      ? usablePreview.data.check.approvable
                        ? 'Có thể lưu bản nháp.'
                        : 'Có quy tắc Chặn chưa đạt.'
                      : !failure
                        ? 'Nhập JSON rồi bấm Kiểm tra để xem lịch.'
                        : null}
            </div>
            {failure && (
              <div role="alert" className="rounded-xl bg-err-bg p-3 text-sm wrap-anywhere text-err">
                <p className="m-0 font-semibold">{failure.message}</p>
                {Boolean(failure.issues?.length) && (
                  <ul className="mb-0 list-disc pl-5">
                    {failure.issues?.map(({ path, message }, index) => {
                      const location = importIssueLocation(path, document);
                      return (
                        <li key={index}>
                          {location && `${location}: `}
                          {message}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
            {failure?.code === 'plan_inputs_unavailable' && (
              <Button variant="secondary" onClick={onWizard}>
                Bổ sung dữ liệu lập plan
              </Button>
            )}
            {failure?.suggestion === 'crazy' && (
              <Button
                variant="secondary"
                onClick={() => {
                  const parsed = PlanImportV1Schema.safeParse(document);
                  if (parsed.success)
                    onCrazy({
                      date: parsed.data.goal.race_date,
                      distanceM: parsed.data.goal.distance_m,
                    });
                }}
              >
                Mở Crazy
              </Button>
            )}
            <Button disabled={!canSave} onClick={() => void save()}>
              Lưu thành bản nháp
            </Button>
          </Card>
          {usablePreview && (
            <>
              <Card title="Xem trước lịch tuần" aside={<SourceTag source="app" />}>
                <table
                  aria-label="Xem trước lịch tuần"
                  className="w-full border-collapse text-left text-sm"
                >
                  <thead>
                    <tr className="text-ink-2">
                      <th scope="col" className="py-2">
                        Tuần
                      </th>
                      <th scope="col" className="py-2 text-right">
                        Số bài
                      </th>
                      <th scope="col" className="py-2 text-right">
                        Quãng đường
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {usablePreview.data.plan.weeks.map((week, i) => (
                      <tr key={week.startDate} className="border-t border-hairline">
                        <th scope="row" className="py-2 font-medium">
                          {formatNumberVi(i + 1)}
                        </th>
                        <td className="py-2 text-right">{formatNumberVi(week.workouts.length)}</td>
                        <td className="py-2 text-right">{formatWeekKm(week.distanceM)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
              <PlanWarnings warnings={usablePreview.data.warnings} />
              <PlanCheckResult check={usablePreview.data.check} />
            </>
          )}
        </section>
      </div>
    </PlanLayout>
  );
}
