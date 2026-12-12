export function Spinner({ label = 'Đang tải…' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-[13px] text-ink-2">
      <span
        aria-hidden="true"
        className="size-5 rounded-full border-2 border-hairline border-t-cobalt motion-safe:animate-spin"
      />
      {label}
    </span>
  );
}
