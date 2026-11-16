import { Skeleton } from 'erxes-ui';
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

/** One record: its icon and name, then where it stands and when; a click opens it. */
export const RecordRow = ({
  onOpen,
  icon,
  name,
  status,
  date,
}: {
  onOpen: () => void;
  icon: ReactNode;
  name: string;
  status: string;
  date: string;
}) => (
  <li>
    <button
      type="button"
      aria-label={name}
      onClick={onOpen}
      className="flex w-full flex-col gap-0.5 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex w-full min-w-0 items-center gap-2">
        {icon}
        <span className="truncate font-medium">{name}</span>
      </span>
      <span className="flex w-full min-w-0 items-center gap-2 text-muted-foreground">
        <span className="truncate">{status}</span>
        <span className="ml-auto flex-none">{date}</span>
      </span>
    </button>
  </li>
);
