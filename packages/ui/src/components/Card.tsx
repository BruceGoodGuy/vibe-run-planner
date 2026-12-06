import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';

export type CardProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  as?: 'section' | 'div' | 'article';
  /** `warn`: card cảnh báo, chỉ nền vàng nhạt (không viền vàng). */
  tone?: 'default' | 'warn';
  /** Tiêu đề nhỏ in hoa; với `section`/`article` thì card được đặt tên bằng tiêu đề này (`aria-labelledby`). */
  title?: ReactNode;
  /** Nội dung bên phải tiêu đề, ví dụ `Pill` hoặc `SourceTag`. */
  aside?: ReactNode;
  children: ReactNode;
};

/** Bento card: nền trắng, bo 20 px, viền mảnh, bóng ánh xanh. */
export function Card({
  as: Tag = 'section',
  tone = 'default',
  title,
  aside,
  children,
  className,
  ...rest
}: CardProps) {
  const titleId = useId();
  // div không có role thì không được gắn aria-labelledby (ARIA 1.2), nên chỉ đặt tên cho section/article.
  const labelled = title !== undefined && rest['aria-label'] === undefined && Tag !== 'div';
  return (
    <Tag
      {...rest}
      aria-labelledby={labelled ? titleId : rest['aria-labelledby']}
      className={cn(
        'flex flex-col gap-3 rounded-[20px] border p-4',
        tone === 'warn' ? 'border-warn-bg bg-warn-bg' : 'border-hairline bg-white shadow-card',
        className,
      )}
    >
      {title !== undefined && (
        <div className="flex items-center justify-between gap-2">
          <h2
            id={titleId}
            className="m-0 text-[13px] font-bold uppercase tracking-[0.06em] text-ink-2"
          >
            {title}
          </h2>
          {aside}
        </div>
      )}
      {children}
    </Tag>
  );
}
