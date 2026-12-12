import { PLAN_WORKOUT_ZONES, type PlanWorkout } from '@run-planner/contracts';
import { Button, Card, Field, SelectField, SourceTag, cn, formatNumberVi } from '@run-planner/ui';
import { useRef, useState, type ReactNode } from 'react';
import { segmentTarget } from './crazy-format';
import {
  REPEAT_LIMITS,
  amountText,
  moved,
  newStep,
  stepAmount,
  unitLabels,
  type DraftNode,
  type DraftRepeat,
  type DraftStep,
  type WorkoutDraft,
} from './workout-edit-format';

export type ZoneTargets = ReadonlyMap<string, PlanWorkout['segments'][number]>;

const dashed =
  'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-dashed border-cobalt bg-white px-4 text-sm font-bold text-cobalt hover:bg-data-50';
const round =
  'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-hairline bg-white text-xl disabled:cursor-not-allowed disabled:opacity-60';

/** Vai trò của bước E quanh đoạn nhanh: khởi động, nghỉ, thả lỏng. */
const easyRoles = { first: 'Khởi động', last: 'Thả lỏng', repeat: 'Nghỉ', middle: 'Chạy nhẹ' };

function OrderActions({
  index,
  count,
  name,
  onMove,
  onRemove,
  children,
}: {
  index: number;
  count: number;
  name: string;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="-mx-2 flex flex-wrap">
      {children}
      {index > 0 && (
        <Button variant="ghost" onClick={() => onMove(-1)}>
          Đưa lên
        </Button>
      )}
      {index < count - 1 && (
        <Button variant="ghost" onClick={() => onMove(1)}>
          Đưa xuống
        </Button>
      )}
      {count > 1 && (
        <Button variant="ghost" onClick={onRemove}>
          Xoá {name}
        </Button>
      )}
    </div>
  );
}

type RowProps<T extends DraftNode> = {
  kind: WorkoutDraft['kind'];
  targets: ZoneTargets;
  editable: boolean;
  /** Có đoạn nhanh trong bài hay không. */
  mixed: boolean;
  open: string | undefined;
  onOpen: (key: string | undefined) => void;
  siblings: readonly T[];
  index: number;
  onChange: (next: readonly T[]) => void;
  onRemove: () => void;
};

function StepRow<T extends DraftNode>({
  step,
  inRepeat = false,
  kind,
  targets,
  editable,
  mixed,
  open,
  onOpen,
  siblings,
  index,
  onChange,
  onRemove,
}: RowProps<T | DraftStep> & { step: DraftStep; inRepeat?: boolean }) {
  const easy = step.zone === 'E';
  const place = inRepeat
    ? 'repeat'
    : index === 0
      ? 'first'
      : index === siblings.length - 1
        ? 'last'
        : 'middle';
  const name = `${easy && mixed ? easyRoles[place] : 'Chạy'} ${amountText(step)}`;
  const target = targets.get(step.zone);
  const expanded = open === step.key;
  const zones: readonly string[] = PLAN_WORKOUT_ZONES[kind];
  const update = (part: Partial<DraftStep>) =>
    onChange(siblings.map((value, i) => (i === index ? { ...step, ...part } : value)));

  return (
    <li className={cn('rounded-xl px-3 py-2', easy ? 'bg-subtle' : 'bg-data-50')}>
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn('w-1.5 self-stretch rounded-full', easy ? 'bg-ink-2' : 'bg-cobalt')}
        />
        <div className="min-w-0 grow">
          <strong className="block text-[15px]">{name}</strong>
          <span className="text-[13px] text-ink-2">
            Vùng {step.zone}
            {target && ` · ${segmentTarget(target)}`}
          </span>
        </div>
        {editable && (
          <Button
            variant="ghost"
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Xong' : 'Sửa'} bước ${name}`}
            onClick={() => onOpen(expanded ? undefined : step.key)}
          >
            {expanded ? 'Xong' : 'Sửa'}
          </Button>
        )}
      </div>
      {editable && expanded && (
        <div className="mt-2 grid gap-2">
          <div className="grid grid-cols-3 gap-2">
            <Field
              label="Số lượng"
              inputMode="numeric"
              autoComplete="off"
              value={step.amount}
              onChange={(event) => update({ amount: event.currentTarget.value.trim() })}
            />
            <SelectField
              label="Đơn vị"
              value={step.unit}
              onChange={(event) => {
                const unit = event.currentTarget.value as DraftStep['unit'];
                update({ unit, amount: { m: '1000', min: '5', s: '30' }[unit] });
              }}
            >
              {Object.entries(unitLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Vùng"
              value={step.zone}
              onChange={(event) => update({ zone: event.currentTarget.value })}
            >
              {[...new Set([...zones, step.zone])].map((value) => (
                <option key={value} value={value}>
                  {value}
                  {zones.includes(value) ? '' : ' (không hợp loại bài)'}
                </option>
              ))}
            </SelectField>
          </div>
          {stepAmount(step) === null && (
            <p role="alert" className="m-0 text-[13px] font-semibold text-err">
              Nhập số nguyên, tối đa {step.unit === 'm' ? '100.000 mét' : '24 giờ'}.
            </p>
          )}
          <OrderActions
            index={index}
            count={siblings.length}
            name="bước"
            onMove={(by) => onChange(moved(siblings, index, by))}
            onRemove={onRemove}
          />
        </div>
      )}
    </li>
  );
}

function RepeatRow({
  block,
  ...row
}: RowProps<DraftNode> & {
  block: DraftRepeat;
}) {
  const { editable, open, onOpen, siblings, index, onChange, onRemove } = row;
  const expanded = open === block.key;
  const replace = (part: Partial<DraftRepeat>) =>
    onChange(siblings.map((value, i) => (i === index ? { ...block, ...part } : value)));

  return (
    <li className="rounded-xl border-2 border-cobalt p-2.5">
      <div className="mb-2 flex items-center gap-2">
        <strong className="grow text-sm">Lặp lại</strong>
        {editable && (
          <button
            type="button"
            aria-label="Giảm số lần lặp"
            className={round}
            disabled={block.repeat <= REPEAT_LIMITS.min}
            onClick={() => replace({ repeat: block.repeat - 1 })}
          >
            −
          </button>
        )}
        <strong role="status" className="min-w-11 text-center text-xl">
          {formatNumberVi(block.repeat)}×
        </strong>
        {editable && (
          <button
            type="button"
            aria-label="Tăng số lần lặp"
            className={round}
            disabled={block.repeat >= REPEAT_LIMITS.max}
            onClick={() => replace({ repeat: block.repeat + 1 })}
          >
            +
          </button>
        )}
      </div>
      <ul role="list" className="m-0 grid list-none gap-2 p-0">
        {block.steps.map((step, i) => (
          <StepRow<DraftStep>
            {...row}
            key={step.key}
            step={step}
            inRepeat
            siblings={block.steps}
            index={i}
            onChange={(steps) => replace({ steps })}
            onRemove={() => {
              replace({ steps: block.steps.filter((_, j) => j !== i) });
              onOpen(block.key);
            }}
          />
        ))}
      </ul>
      {editable && (
        <Button
          variant="ghost"
          className="-ml-1 mt-1"
          aria-expanded={expanded}
          onClick={() => onOpen(expanded ? undefined : block.key)}
        >
          {expanded ? 'Xong' : 'Sửa khối'}
        </Button>
      )}
      {editable && expanded && (
        <OrderActions
          index={index}
          count={siblings.length}
          name="khối"
          onMove={(by) => onChange(moved(siblings, index, by))}
          onRemove={onRemove}
        >
          <Button
            variant="ghost"
            onClick={() => {
              const step = newStep();
              replace({ steps: [...block.steps, step] });
              onOpen(step.key);
            }}
          >
            + Bước trong khối
          </Button>
        </OrderActions>
      )}
    </li>
  );
}

/** Danh sách bước và khối lặp. Pace hiện ở đây lấy từ lịch do máy chủ tính. */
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

  return (
    <Card as="div" className="gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="m-0 text-base font-bold">
          Các bước
        </h2>
        <SourceTag source="app" />
      </div>
      <ul role="list" className="m-0 grid list-none gap-2.5 p-0">
        {steps.map((node, index) => {
          const row = {
            kind,
            targets,
            editable,
            mixed,
            open,
            onOpen: setOpen,
            siblings: steps,
            index,
            onChange,
            onRemove: () => {
              onChange(steps.filter((_, i) => i !== index));
              // Nút vừa bấm biến mất: đưa tiêu điểm về đầu danh sách.
              heading.current?.focus();
            },
          };
          return 'repeat' in node ? (
            <RepeatRow {...row} key={node.key} block={node} />
          ) : (
            <StepRow<DraftNode> {...row} key={node.key} step={node} />
          );
        })}
      </ul>
      {editable && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={dashed} onClick={() => add(newStep())}>
            + Bước
          </button>
          <button type="button" className={dashed} onClick={addRepeat}>
            + Khối lặp
          </button>
        </div>
      )}
    </Card>
  );
}
