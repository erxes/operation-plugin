import { cn, RecordLink, type RecordRef, Skeleton } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const Note = ({ children }: { children: ReactNode }) => (
  <p className="py-1 text-sm text-muted-foreground">{children}</p>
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

  if (loading) return <Skeleton className="h-9" />;

  if (error) return <Note>{error.message}</Note>;

  if (empty) return <Note>{t('none-yet', 'None yet')}</Note>;

  // A row's hover reaches past its text, which lines up with the header.
  return <ul className="-mx-2 flex flex-col">{children}</ul>;
};

/**
 * One record: its kind's icon in a tile, its reference (greyed, such as `E-11`) and name, then a
 * line of `details` such as its status, assignee and due date; a link to it. A `closed`
 * record (done or cancelled) is faded. `action` is a button beside it, such as Unlink.
 */
export const RecordRow = ({
  record,
  icon,
  reference,
  name,
  closed = false,
  details,
  action,
}: {
  record: RecordRef;
  icon: ReactNode;
  reference?: string;
  name: string;
  closed?: boolean;
  details: ReactNode;
  action?: ReactNode;
}) => (
  <li className="group flex items-center gap-1">
    {/* Named by what it shows, details included, so the name matches the visible text. */}
    <RecordLink record={record} look="row">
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
    </RecordLink>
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
