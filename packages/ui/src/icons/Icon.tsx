import type { ReactNode, SVGProps } from 'react';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

/** Icon SVG nét 2 px theo màu chữ hiện tại. Luôn `aria-hidden`: nghĩa phải nằm ở chữ đi kèm. */
function createIcon(paths: ReactNode, displayName: string) {
  function Icon({ size = 22, ...rest }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        {...rest}
      >
        {paths}
      </svg>
    );
  }
  Icon.displayName = displayName;
  return Icon;
}

export const IconHome = createIcon(<path d="M4 11l8-7 8 7v9H4z" />, 'IconHome');
export const IconCalendar = createIcon(
  <>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </>,
  'IconCalendar',
);
export const IconChart = createIcon(<path d="M4 19h16M6 15l4-5 4 3 5-7" />, 'IconChart');
export const IconInbox = createIcon(<path d="M5 5h14v10H9l-4 4z" />, 'IconInbox');
export const IconShield = createIcon(
  <path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" />,
  'IconShield',
);
export const IconArrowRight = createIcon(<path d="M5 12h14M13 6l6 6-6 6" />, 'IconArrowRight');
export const IconChevronLeft = createIcon(<path d="M15 5l-7 7 7 7" />, 'IconChevronLeft');
export const IconChevronRight = createIcon(<path d="M9 5l7 7-7 7" />, 'IconChevronRight');
export const IconClose = createIcon(<path d="m6 6 12 12M18 6 6 18" />, 'IconClose');
export const IconMinus = createIcon(<path d="M6 12h12" />, 'IconMinus');
export const IconPlus = createIcon(<path d="M6 12h12M12 6v12" />, 'IconPlus');
export const IconInfo = createIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5m0-8h.01" />
  </>,
  'IconInfo',
);
export const IconClock = createIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>,
  'IconClock',
);
export const IconSwap = createIcon(
  <path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" />,
  'IconSwap',
);
