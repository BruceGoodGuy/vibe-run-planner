import type { ReactNode } from 'react';
import { SourceTag, type SourceTagProps } from './SourceTag';

export type StatTileProps = {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  source?: Exclude<SourceTagProps['source'], 'ai'>;
};

export function StatTile({ label, value, note, source }: StatTileProps) {
  return (
    <dl className="m-0 rounded-[14px] bg-subtle p-3">
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="m-0 text-[22px] font-bold tabular-nums">{value}</dd>
      {(note || source) && (
        <dd className="m-0 flex flex-wrap items-center gap-1 text-[13px] text-ink-2">
          {note}
          {source && <SourceTag source={source} />}
        </dd>
      )}
    </dl>
  );
}
