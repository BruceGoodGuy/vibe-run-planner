import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn';

/**
 * - `primary`: nút chính, mỗi màn chỉ một (DESIGN.md §2).
 * - `secondary`: viền cobalt.
 * - `inverse`: nền trắng chữ cobalt, dùng trên nền cobalt (HeroCard).
 * - `ghost`: không nền, cho hành động phụ.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'inverse' | 'ghost';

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

const base =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-sm font-bold no-underline select-none cursor-pointer';

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-cobalt text-white uppercase tracking-[0.02em] hover:bg-cobalt-hover hover:text-white',
  secondary:
    'border-[1.5px] border-cobalt bg-white text-cobalt uppercase tracking-[0.02em] hover:border-cobalt-hover hover:text-cobalt-hover',
  inverse: 'bg-white text-cobalt uppercase tracking-[0.02em] hover:bg-data-50 hover:text-cobalt',
  ghost: 'min-h-11 bg-transparent px-3 text-cobalt hover:bg-subtle hover:text-cobalt-hover',
};

const disabledClass = 'cursor-not-allowed opacity-60';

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
      ...rest
    } = props;
    const classes = cn(
      base,
      variants[variant],
      fullWidth && 'w-full',
      disabled && disabledClass,
      className,
    );
    return (
      <a
        {...rest}
        href={disabled ? undefined : href}
        aria-disabled={disabled ? true : undefined}
        className={classes}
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
      className={cn(
        base,
        variants[variant],
        fullWidth && 'w-full',
        disabled && disabledClass,
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}
