import { cn, Skeleton } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const Note = ({ children }: { children: ReactNode }) => (
  <p className="px-2 py-1 text-xs text-muted-foreground">{children}</p>
);

/** A short list of records in a panel tab: loading, its error, "none yet", or the rows. */
export const RecordRows = ({
  loading,
  error,
  empty,
  children,
}: {
  loading: boolean;
  error: Error | null;
  empty: boolean;
  children: ReactNode;
}) => {
  const { t } = useTranslation('operation');

  if (loading) return <Skeleton className="mx-2 h-8" />;

  if (error) return <Note>{error.message}</Note>;

  if (empty) return <Note>{t('none-yet', 'None yet')}</Note>;

  return <ul className="flex flex-col">{children}</ul>;
};

/**
 * One record: its kind's icon in a tile, its reference (greyed, such as `E-11`) and name, then a
 * line of `details` such as its status, assignee and due date; a click opens it. A `closed`
 * record (done or cancelled) is faded. `action` is a button beside it, such as Unlink.
 */
export const RecordRow = ({
  onOpen,
  icon,
  reference,
  name,
  closed = false,
  details,
  action,
}: {
  onOpen: () => void;
  icon: ReactNode;
  reference?: string;
  name: string;
  closed?: boolean;
  details: ReactNode;
  action?: ReactNode;
}) => (
  <li className="group flex items-center gap-1 rounded-md hover:bg-accent">
    {/* Named by what it shows, details included, so the name matches the visible text. */}
    <button
      type="button"
      onClick={onOpen}
      className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden="true"
        className="flex size-8 flex-none items-center justify-center rounded-md border bg-background text-muted-foreground *:size-4"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className={cn('truncate text-sm font-medium', closed && 'text-muted-foreground')}>
          {reference && (
            <span className="font-normal text-muted-foreground tabular-nums">{reference}</span>
          )}
          {/* A real space, so the name reads as two words, not "E-11Fix". */}
          {reference && ' '}
          {name}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          {details}
        </span>
      </span>
    </button>
    {action}
  </li>
);

/** One fact on a row's details line: a small icon (`size-3.5`) and its text. */
export const RecordDetail = ({
  icon,
  className,
  children,
}: {
  icon: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <span className={cn('inline-flex min-w-0 items-center gap-1', className)}>
    {icon}
    <span className="truncate">{children}</span>
  </span>
);
