import { PLAN_WORKOUT_ZONES, type PlanWorkout } from '@run-planner/contracts';
import {
  Button,
  Card,
  Field,
  IconButton,
  IconPlus,
  IconSwap,
  SelectField,
  Sheet,
  SourceTag,
  Stepper,
  cn,
  formatNumberVi,
} from '@run-planner/ui';
import { useRef, useState } from 'react';
import { segmentTarget } from './crazy-format';
import {
  REPEAT_LIMITS,
  amountText,
  moved,
  newStep,
  stepAmount,
  unitLabels,
  type DraftNode,
  type DraftStep,
  type WorkoutDraft,
} from './workout-edit-format';

export type ZoneTargets = ReadonlyMap<string, PlanWorkout['segments'][number]>;

const easyRoles = { first: 'Khởi động', last: 'Thả lỏng', repeat: 'Nghỉ', middle: 'Chạy nhẹ' };
const unitDefaults = { m: '1000', min: '5', s: '30' } satisfies Record<DraftStep['unit'], string>;
const amountControls = {
  m: { label: 'quãng đường (mét)', increment: 100, max: 100_000, amount: 'Quãng đường' },
  min: { label: 'thời gian (phút)', increment: 1, max: 1_440, amount: 'Thời gian' },
  s: { label: 'thời gian (giây)', increment: 1, max: 86_400, amount: 'Thời gian' },
} satisfies Record<DraftStep['unit'], object>;

function PencilIcon() {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m13.5 6.5 4 4M4 20l1-5L16 4a2.8 2.8 0 0 1 4 4L9 19z" />
    </svg>
  );
}

function OrderActions({
  index,
  count,
  name,
  onMove,
}: {
  index: number;
  count: number;
  name: string;
  onMove: (by: -1 | 1) => void;
}) {
  return (
    <div className="flex flex-wrap">
      <Button
        variant="ghost"
        aria-label={`Đưa ${name} lên`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      >
        Đưa lên
      </Button>
      <Button
        variant="ghost"
        aria-label={`Đưa ${name} xuống`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        Đưa xuống
      </Button>
    </div>
  );
}

type StepRowProps = {
  step: DraftStep;
  inRepeat?: boolean;
  kind: WorkoutDraft['kind'];
  targets: ZoneTargets;
  editable: boolean;
  mixed: boolean;
  expanded: boolean;
  ordering: boolean;
  index: number;
  count: number;
  onOpen: (open: boolean) => void;
  onSave: (step: DraftStep) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
};

function StepRow({
  step,
  inRepeat,
  kind,
  targets,
  editable,
  mixed,
  expanded,
  ordering,
  index,
  count,
  onOpen,
  onSave,
  onMove,
  onRemove,
}: StepRowProps) {
  const [edited, setEdited] = useState<DraftStep>();
  const draft = edited ?? step;
  const place = inRepeat
    ? 'repeat'
    : index === 0
      ? 'first'
      : index === count - 1
        ? 'last'
        : 'middle';
  const easy = step.zone === 'E';
  const name = `${easy && mixed ? easyRoles[place] : 'Chạy'} ${amountText(step)}`;
  const target = targets.get(step.zone);
  const draftTarget = targets.get(draft.zone);
  const draftValid = stepAmount(draft) !== null;
  const zones: readonly string[] = PLAN_WORKOUT_ZONES[kind];
  const amount = amountControls[draft.unit];
  const update = (part: Partial<DraftStep>) => setEdited({ ...draft, ...part });

  function changeOpen(open: boolean) {
    if (!open) setEdited(undefined);
    onOpen(open);
  }

  return (
    <li className="workout-step">
      <div className="workout-step-row">
        <span
          aria-hidden="true"
          className={cn(
            'my-1 w-1.5 shrink-0 self-stretch rounded-full',
            !easy ? 'bg-quality' : inRepeat && mixed ? 'bg-rest' : 'bg-easy',
          )}
        />
        <div className="min-w-0 grow">
          <strong className="block text-[17px] font-semibold">{name}</strong>
          <span className="text-[13px] text-ink-2">
            Vùng {step.zone}
            {target && ` · ${segmentTarget(target)}`}
          </span>
        </div>
        {editable && (
          <Sheet
            title="Sửa bước"
            open={expanded}
            onOpenChange={changeOpen}
            trigger={
              <IconButton aria-label={`Sửa bước ${name}`} className="workout-step-edit">
                <PencilIcon />
              </IconButton>
            }
            footer={
              <>
                <Button
                  fullWidth
                  disabled={!draftValid}
                  onClick={() => {
                    onSave(draft);
                    changeOpen(false);
                  }}
                >
                  Lưu bước
                </Button>
                {count > 1 && (
                  <Button
                    variant="ghost"
                    fullWidth
                    className="workout-step-delete"
                    onClick={() => {
                      changeOpen(false);
                      onRemove();
                    }}
                  >
                    Xoá bước này
                  </Button>
                )}
              </>
            }
          >
            <div className="grid min-w-0 gap-4 pt-2">
              <h3 className="m-0 text-[19px] font-semibold">{name}</h3>
              <SelectField
                label="Vùng"
                value={draft.zone}
                onChange={(event) => update({ zone: event.currentTarget.value })}
              >
                {[...new Set([...zones, draft.zone])].map((value) => (
                  <option key={value} value={value}>
                    {value}
                    {zones.includes(value) ? '' : ' (không hợp loại bài)'}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Đơn vị"
                value={draft.unit}
                onChange={(event) => {
                  const unit = event.currentTarget.value as DraftStep['unit'];
                  update({ unit, amount: unitDefaults[unit] });
                }}
              >
                {Object.entries(unitLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <div className="workout-step-amount" data-invalid={!draftValid ? '' : undefined}>
                <span className="text-[15px]">{amount.amount}</span>
                <Stepper
                  label={amount.label}
                  value={draftValid ? Number(draft.amount) : 1}
                  min={1}
                  max={amount.max}
                  step={amount.increment}
                  onChange={(value) => update({ amount: String(value) })}
                />
              </div>
              <Field
                label="Số lượng"
                inputMode="numeric"
                autoComplete="off"
                value={draft.amount}
                onChange={(event) => update({ amount: event.currentTarget.value.trim() })}
                error={
                  !draftValid &&
                  `Nhập số nguyên, tối đa ${draft.unit === 'm' ? '100.000 mét' : '24 giờ'}.`
                }
              />
              {draftTarget && (
                <div className="grid justify-items-start gap-2">
                  <p className="m-0 text-sm text-ink-2">
                    {draftTarget.target.method === 'pace' ? 'Pace mục tiêu' : 'Cường độ mục tiêu'} ·{' '}
                    {segmentTarget(draftTarget)}
                  </p>
                  <SourceTag source="app" />
                </div>
              )}
            </div>
          </Sheet>
        )}
      </div>
      {ordering && count > 1 && (
        <OrderActions index={index} count={count} name={name} onMove={onMove} />
      )}
    </li>
  );
}

/** Danh sách bước và khối lặp. Pace lấy từ lịch do máy chủ tính. */
export function WorkoutSteps({
  kind,
  steps,
  targets,
  editable,
  onChange,
}: Pick<WorkoutDraft, 'kind' | 'steps'> & {
  targets: ZoneTargets;
  editable: boolean;
  onChange: (steps: readonly DraftNode[]) => void;
}) {
  const [open, setOpen] = useState<string>();
  const [repeatOpen, setRepeatOpen] = useState<string>();
  const [ordering, setOrdering] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const mixed = steps.some((node) =>
    ('repeat' in node ? node.steps : [node]).some(({ zone }) => zone !== 'E'),
  );

  function add(node: DraftNode, opened = node.key) {
    onChange([...steps, node]);
    setOpen(opened);
  }

  function addRepeat() {
    const zone = PLAN_WORKOUT_ZONES[kind].find((value) => value !== 'E');
    const fast: DraftStep = { ...newStep(zone), unit: 's', amount: '20' };
    const rest: DraftStep = { ...newStep(), unit: 'min', amount: '1' };
    add({ key: crypto.randomUUID(), repeat: 2, steps: [fast, rest] }, fast.key);
  }

  function stepRow<T extends DraftNode>(
    step: DraftStep,
    index: number,
    siblings: readonly T[],
    setSiblings: (next: readonly (T | DraftStep)[]) => void,
    inRepeat = false,
  ) {
    return (
      <StepRow
        key={step.key}
        step={step}
        inRepeat={inRepeat}
        kind={kind}
        targets={targets}
        editable={editable}
        mixed={mixed}
        expanded={open === step.key}
        ordering={editable && ordering}
        index={index}
        count={siblings.length}
        onOpen={(isOpen) => setOpen(isOpen ? step.key : undefined)}
        onSave={(value) => setSiblings(siblings.map((item, i) => (i === index ? value : item)))}
        onMove={(by) => setSiblings(moved(siblings, index, by))}
        onRemove={() => {
          setSiblings(siblings.filter((_, i) => i !== index));
          heading.current?.focus();
        }}
      />
    );
  }

  return (
    <Card as="div" className="workout-edit-steps">
      <div className="workout-steps-heading">
        <h2 ref={heading} tabIndex={-1} className="m-0 text-[19px] font-semibold">
          Các bước
        </h2>
        {editable && (
          <Button
            variant="ghost"
            aria-pressed={ordering}
            onClick={() => setOrdering((value) => !value)}
          >
            <IconSwap size={17} />
            {ordering ? 'Xong' : 'Sắp xếp'}
          </Button>
        )}
      </div>
      <ul role="list" className="m-0 grid list-none gap-2.5 p-0">
        {steps.map((node, index) => {
          if (!('repeat' in node)) return stepRow<DraftNode>(node, index, steps, onChange);
          const replace = (part: Partial<typeof node>) =>
            onChange(steps.map((value, i) => (i === index ? { ...node, ...part } : value)));
          const repeatExpanded = repeatOpen === node.key;
          return (
            <li key={node.key} className="workout-step-repeat">
              <div className="workout-repeat-heading">
                <strong className="text-[17px] font-semibold">Lặp lại</strong>
                {editable ? (
                  <Stepper
                    label="số lần lặp"
                    value={node.repeat}
                    min={REPEAT_LIMITS.min}
                    max={REPEAT_LIMITS.max}
                    onChange={(repeat) => replace({ repeat })}
                  />
                ) : (
                  <span>{formatNumberVi(node.repeat)}×</span>
                )}
              </div>
              <ul role="list" className="m-0 grid list-none gap-2 p-0">
                {node.steps.map((step, i) =>
                  stepRow(step, i, node.steps, (next) => replace({ steps: next }), true),
                )}
              </ul>
              {editable && ordering && steps.length > 1 && (
                <OrderActions
                  index={index}
                  count={steps.length}
                  name="khối lặp"
                  onMove={(by) => onChange(moved(steps, index, by))}
                />
              )}
              {editable && (
                <Button
                  variant="ghost"
                  className="justify-self-start"
                  aria-expanded={repeatExpanded}
                  onClick={() => setRepeatOpen(repeatExpanded ? undefined : node.key)}
                >
                  {repeatExpanded ? 'Xong' : 'Sửa khối'}
                </Button>
              )}
              {editable && repeatExpanded && (
                <div className="flex flex-wrap">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const step = newStep();
                      replace({ steps: [...node.steps, step] });
                      setOpen(step.key);
                    }}
                  >
                    + Bước trong khối
                  </Button>
                  {steps.length > 1 && (
                    <Button
                      variant="ghost"
                      className="workout-step-delete"
                      onClick={() => {
                        onChange(steps.filter((_, i) => i !== index));
                        heading.current?.focus();
                      }}
                    >
                      Xoá khối
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="workout-step-actions">
        {editable && (
          <>
            <Button variant="secondary" onClick={() => add(newStep())}>
              <IconPlus size={17} /> Bước
            </Button>
            <Button variant="secondary" onClick={addRepeat}>
              <IconPlus size={17} /> Khối lặp
            </Button>
          </>
        )}
        <SourceTag source="app" />
      </div>
    </Card>
  );
}
