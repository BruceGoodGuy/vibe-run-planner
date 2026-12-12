import { ListGroup, ListRow, Sheet } from '@run-planner/ui';
import { useId, useState, useSyncExternalStore } from 'react';
import { getTheme, setTheme, subscribeToTheme, type Theme } from '../../lib/theme';

const OPTIONS = [
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
  { value: 'system', label: 'Theo hệ thống' },
] as const;

function ThemePreview({ theme }: { theme: Theme }) {
  const sides = theme === 'system' ? (['light', 'dark'] as const) : [theme];
  return (
    <span className="settings-preview" aria-hidden="true">
      {sides.map((side) => (
        <span className="settings-preview-side" data-theme={side} key={side}>
          <span />
          <span />
          <span />
          <span />
        </span>
      ))}
    </span>
  );
}

function ThemeChoices({ theme }: { theme: Theme }) {
  const name = useId();
  return (
    <>
      <fieldset className="settings-theme-choices">
        <legend className="sr-only">Giao diện</legend>
        {OPTIONS.map(({ value, label }) => (
          <label className="settings-theme-choice" key={value}>
            <input
              className="sr-only"
              type="radio"
              name={name}
              checked={theme === value}
              onChange={() => setTheme(value)}
            />
            <ThemePreview theme={value} />
            <span className="settings-theme-caption">
              <span className="settings-theme-check" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">
                  <path
                    d="m3.5 8 3 3 6-6"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              {label}
            </span>
          </label>
        ))}
      </fieldset>
      <p className="m-0 mt-5 text-footnote text-ink-2">
        Theo hệ thống dùng chế độ sáng hoặc tối của máy bạn. Thay đổi có hiệu lực ngay.
      </p>
    </>
  );
}

export function SettingsAppearance() {
  const theme = useSyncExternalStore(subscribeToTheme, getTheme);
  const [open, setOpen] = useState(false);
  const selection = OPTIONS.find(({ value }) => value === theme)?.label;

  return (
    <>
      <ListGroup className="min-[900px]:hidden">
        <ListRow
          icon={
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z" />
            </svg>
          }
          title="Giao diện"
          value={selection}
          onClick={() => setOpen(true)}
        />
      </ListGroup>
      <div className="hidden min-[900px]:block">
        <ThemeChoices theme={theme} />
      </div>
      <Sheet title="Giao diện" open={open} onOpenChange={setOpen}>
        <ThemeChoices theme={theme} />
      </Sheet>
    </>
  );
}
