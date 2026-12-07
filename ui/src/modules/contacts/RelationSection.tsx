import { IconChevronDown, IconPlus, IconUnlink } from '@tabler/icons-react';
import { Button, DropdownMenu, Spinner } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * A group in a contact's tab: its title and count, its buttons (Connect, New) on the right, then
 * its rows.
 */
export const RelationSection = ({
  title,
  count,
  actions,
  children,
}: {
  title: string;
  count: number | undefined;
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <section aria-label={title} className="flex flex-col">
    <header className="flex min-h-9 items-center gap-1.5 px-2">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {count !== undefined && (
        <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      )}
      <div className="ml-auto flex items-center gap-0.5">{actions}</div>
    </header>
    {children}
  </section>
);

/** A small header button: an icon and a short word, named in full for screen readers. */
export const SectionButton = ({
  label,
  text,
  icon,
  onClick,
}: {
  /** The full name, such as "Connect task". */
  label: string;
  /** What it shows, such as "Connect". */
  text: string;
  icon: ReactNode;
  onClick: () => void;
}) => (
  <Button variant="ghost" size="sm" aria-label={label} title={label} onClick={onClick}>
    {icon}
    {text}
  </Button>
);

/** One thing New makes: its icon, its name, and what opens. */
export type NewChoice = { key: string; icon: ReactNode; label: string; onSelect: () => void };

/**
 * New in a header: one button and a short menu of what it makes, so a tab with tasks and triages
 * has one New instead of a New per section.
 */
export const NewMenu = ({ choices }: { choices: NewChoice[] }) => {
  const { t } = useTranslation('operation');

  if (!choices.length) return null;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger render={<Button variant="ghost" size="sm" />}>
        <IconPlus />
        {t('new', 'New')}
        <IconChevronDown className="text-muted-foreground" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="w-40">
        {choices.map((choice) => (
          <DropdownMenu.Item key={choice.key} onClick={choice.onSelect}>
            {choice.icon}
            {choice.label}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** Unlink on a row: asks first (`useUnlink`). */
export const UnlinkButton = ({
  label,
  pending,
  onUnlink,
}: {
  label: string;
  pending: boolean;
  onUnlink: () => void;
}) => (
  <Button
    variant="ghost"
    size="icon"
    tone="muted"
    className="size-7 flex-none"
    aria-label={label}
    title={label}
    disabled={pending}
    onClick={onUnlink}
  >
    {pending ? <Spinner /> : <IconUnlink />}
  </Button>
);
