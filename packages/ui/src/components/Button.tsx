import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn';

/**
 * - `primary`: nút chính, mỗi màn chỉ một (DESIGN.md §2).
 * - `secondary`: nền track.
 * - `inverse`: nền trắng chữ cobalt, dùng trên nền cobalt (HeroCard).
 * - `ghost`: không nền, cho hành động phụ.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'inverse' | 'ghost' | 'tinted' | 'danger';

type CommonProps = {
  variant?: ButtonVariant;
  /** Chiếm hết bề ngang khung chứa. */
  fullWidth?: boolean;
  /** Icon đặt trước chữ; nên là icon trong `packages/ui/icons`. */
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
};

export type ButtonAsButtonProps = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & { href?: undefined };

export type ButtonAsLinkProps = CommonProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children' | 'href'> & {
    href: string;
    /** Link bị vô hiệu: bỏ `href` để không bấm được và gắn `aria-disabled`. */
    disabled?: boolean;
  };

export type ButtonProps = ButtonAsButtonProps | ButtonAsLinkProps;

// `cn` chỉ nối chuỗi, không gộp class trùng thuộc tính: thuộc tính mà biến thể hay trạng thái đổi
// (chiều cao, padding, con trỏ, hover) không được đặt ở `base`.
const base =
  'inline-flex items-center justify-center gap-2 rounded-[14px] min-[900px]:rounded-xl text-[17px] font-semibold no-underline select-none';

const variants: Record<ButtonVariant, string> = {
  primary: 'min-h-[50px] px-4 bg-cobalt text-on-tint',
  secondary: 'min-h-11 px-4 bg-track text-ink',
  tinted: 'min-h-11 px-4 bg-data-50 text-cobalt',
  danger:
    'min-h-11 px-4 bg-err text-on-tint focus-visible:outline-on-tint focus-visible:outline-offset-[-5px]',
  inverse: 'min-h-12 px-4 bg-on-tint text-cobalt',
  ghost: 'min-h-11 px-3 bg-transparent text-cobalt',
};

/** Hover chỉ khi bấm được: nút tắt không đổi màu như đang bấm được. */
const hovers: Record<ButtonVariant, string> = {
  primary: 'hover:bg-cobalt-hover hover:text-on-tint',
  secondary: 'hover:bg-subtle',
  tinted: 'hover:text-cobalt-hover',
  danger: 'hover:brightness-95',
  inverse: 'hover:bg-data-50 hover:text-cobalt',
  ghost: 'hover:bg-subtle hover:text-cobalt-hover',
};

function classesFor(
  variant: ButtonVariant,
  disabled: boolean | undefined,
  fullWidth: boolean | undefined,
  className: string | undefined,
): string {
  return cn(
    base,
    variants[variant],
    disabled ? 'cursor-not-allowed opacity-60' : cn('cursor-pointer', hovers[variant]),
    fullWidth && 'w-full',
    className,
  );
}

export function Button(props: ButtonProps) {
  if (props.href !== undefined) {
    const {
      variant = 'primary',
      fullWidth,
      icon,
      children,
      className,
      href,
      disabled,
      onClick,
      ...rest
    } = props;
    return (
      <a
        {...rest}
        // Link tắt: bỏ href và onClick; giữ role link để trình đọc màn hình vẫn đọc là link (đang tắt).
        href={disabled ? undefined : href}
        onClick={disabled ? undefined : onClick}
        role={disabled ? 'link' : undefined}
        aria-disabled={disabled ? true : undefined}
        className={classesFor(variant, disabled, fullWidth, className)}
      >
        {icon}
        {children}
      </a>
    );
  }

  const {
    variant = 'primary',
    fullWidth,
    icon,
    children,
    className,
    type = 'button',
    disabled,
    ...rest
  } = props;
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      className={classesFor(variant, disabled, fullWidth, className)}
    >
      {icon}
      {children}
    </button>
  );
}
