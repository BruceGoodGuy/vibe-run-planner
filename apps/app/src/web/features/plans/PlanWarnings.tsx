import type { PlanWarning } from '@run-planner/contracts';
import { Card, SourceTag } from '@run-planner/ui';
import { planWarningText } from './rule-text';

/** Mục Cảnh báo của plan import và plan đã sửa bài, không chặn lưu hay kích hoạt. */
export function PlanWarnings({ warnings }: { readonly warnings: readonly PlanWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <Card title="Cảnh báo" aside={<SourceTag source="rule" />}>
      <p className="m-0 text-sm text-ink-2">Các mục này không chặn lưu hay kích hoạt plan.</p>
      <ul className="m-0 list-disc space-y-1 rounded-xl bg-warn-bg py-2 pr-3 pl-8 text-sm text-warn tabular-nums">
        {warnings.map((warning) => (
          <li key={`${warning.code}-${warning.date ?? warning.weekIndex}`}>
            {planWarningText(warning)}
          </li>
        ))}
      </ul>
    </Card>
  );
}
