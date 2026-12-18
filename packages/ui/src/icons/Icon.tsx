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

export const IconHome = createIcon(
  <path d="M3 10.5 10.7 4a2 2 0 0 1 2.6 0l7.7 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Zm6 10.5v-8h6v8" />,
  'IconHome',
);
export const IconCalendar = createIcon(
  <>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </>,
  'IconCalendar',
);
export const IconChart = createIcon(
  <path d="M3 3v16a2 2 0 0 0 2 2h16M8 17v-4m5 4V5m5 12V9" />,
  'IconChart',
);
export const IconSparkles = createIcon(
  <path d="m12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2Z" />,
  'IconSparkles',
);
export const IconSettings = createIcon(
  <>
    <path
      d="M9.5 3h5l.7 2.7 2 .9 2.5-.9 2.4 4.1-1.9 2 .1 2.2 1.8 1.9-2.4 4.1-2.6-.8-2 .9-.6 2.9h-5l-.6-2.9-2-.9-2.6.8-2.4-4.1L3.8 14l.1-2.2-1.9-2 2.4-4.1 2.5.9 2-.9z"
      transform="translate(.6 -.4) scale(.95)"
    />
    <circle cx="12" cy="12" r="3" />
  </>,
  'IconSettings',
);
export const IconPulse = createIcon(<path d="M3 12h4l2.5-8 5 16 2.5-8h4" />, 'IconPulse');
export const IconKey = createIcon(
  <>
    <circle cx="7.5" cy="16.5" r="4.5" />
    <path d="M11 13 21 3m-3 3 3 3m-6 0 2 2" />
  </>,
  'IconKey',
);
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
export const IconMoon = createIcon(
  <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  'IconMoon',
);
export const IconHeart = createIcon(
  <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  'IconHeart',
);
export const IconCheck = createIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12 3 3 5-6" />
  </>,
  'IconCheck',
);
export const IconAlert = createIcon(
  <>
    <path d="M12 3 2 20h20z" />
    <path d="M12 10v4m0 3h.01" />
  </>,
  'IconAlert',
);
export const IconArrowUp = createIcon(<path d="M12 19V5M6 11l6-6 6 6" />, 'IconArrowUp');
export const IconArrowDown = createIcon(<path d="M12 5v14M6 13l6 6 6-6" />, 'IconArrowDown');
