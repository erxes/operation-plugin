import { Combobox, Command, cn, Popover, RecordTableInlineCell } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type PickerOption = { value: string; label: string; icon?: ReactNode };

type Common = {
  options: PickerOption[];
  /** Names the control for screen readers. */
  label: string;
  placeholder?: string;
  /** Server-side search: options are already filtered by `search`. */
  onSearch?: (search: string) => void;
  loading?: boolean;
  disabled?: boolean;
  /** `ghost` for a property row, `outline` in forms, `cell` in a record table. */
  variant?: 'ghost' | 'outline' | 'cell';
  className?: string;
  /** Show only the option's icon; its label stays for screen readers. */
  iconOnly?: boolean;
  /** What an empty list says, when it can say why. */
  empty?: string;
};

/**
 * The closed control. Its name is the label, then what it shows, such as "Lead: Olivia Owner":
 * the label is screen-reader text inside it, so the name always holds the visible text.
 */
const Trigger = ({
  label,
  disabled,
  variant,
  className,
  children,
}: Pick<Common, 'label' | 'disabled' | 'variant' | 'className'> & { children: ReactNode }) => {
  const content = (
    <span className="flex min-w-0 items-center gap-2">
      <span className="sr-only">{label}: </span>
      {children}
    </span>
  );

  return variant === 'cell' ? (
    <RecordTableInlineCell.Trigger disabled={disabled} className={className}>
      {content}
    </RecordTableInlineCell.Trigger>
  ) : (
    <Combobox.Trigger
      disabled={disabled}
      variant={variant === 'ghost' ? 'ghost' : 'outline'}
      className={cn('h-8 min-w-0 justify-start', className)}
      hideChevron={variant === 'ghost'}
    >
      {content}
    </Combobox.Trigger>
  );
};

/** An option's icon in the closed control: its label beside it names it. */
const Decor = ({ children }: { children: ReactNode }) => (
  <span aria-hidden="true" className="inline-flex shrink-0">
    {children}
  </span>
);

/** The open list: over the cell in a record table, under the control elsewhere. */
const Content = ({ variant, children }: Pick<Common, 'variant'> & { children: ReactNode }) =>
  variant === 'cell' ? (
    <RecordTableInlineCell.Content>{children}</RecordTableInlineCell.Content>
  ) : (
    <Combobox.Content className="w-64">{children}</Combobox.Content>
  );

/** The searchable list a picker opens, for menus that pick the same way. */
export const PickerList = ({
  options,
  onSearch,
  loading,
  selected,
  onSelect,
  none,
  empty,
}: Pick<Common, 'options' | 'onSearch' | 'loading' | 'empty'> & {
  selected: (value: string) => boolean;
  onSelect: (value: string) => void;
  none?: string;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Command shouldFilter={!onSearch}>
      <Command.Input placeholder={t('search', 'Search')} onValueChange={onSearch} focusOnMount />
      <Command.List>
        {empty && !loading ? (
          <Command.Empty>
            <p className="p-8 text-center text-muted-foreground">{empty}</p>
          </Command.Empty>
        ) : (
          <Combobox.Empty loading={loading} />
        )}
        {none && (
          <Command.Item value="__none" onSelect={() => onSelect('')}>
            <span className="text-muted-foreground">{none}</span>
            <Combobox.Check checked={selected('')} />
          </Command.Item>
        )}
        {options.map((option) => (
          <Command.Item
            key={option.value}
            value={`${option.label} ${option.value}`}
            onSelect={() => onSelect(option.value)}
          >
            {option.icon}
            <span className="truncate">{option.label}</span>
            <Combobox.Check checked={selected(option.value)} />
          </Command.Item>
        ))}
      </Command.List>
    </Command>
  );
};

/** One value from a searchable list; `none` offers clearing it. */
export const Picker = ({
  value,
  onChange,
  none,
  display,
  ...common
}: Common & {
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  none?: string;
  /** What the closed control shows, when the option's label isn't enough. */
  display?: ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  const current = common.options.find((option) => option.value === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Trigger {...common}>
        {display ??
          (current ? (
            <>
              <Decor>{current.icon}</Decor>
              <span className={common.iconOnly ? 'sr-only' : 'truncate'}>{current.label}</span>
            </>
          ) : (
            <span className="truncate text-muted-foreground">{none ?? common.placeholder}</span>
          ))}
      </Trigger>
      <Content variant={common.variant}>
        <PickerList
          {...common}
          none={none}
          selected={(candidate) => candidate === (value ?? '')}
          onSelect={(next) => {
            onChange(next || null);
            setOpen(false);
          }}
        />
      </Content>
    </Popover>
  );
};

/** Several values; the list stays open while picking. */
export const MultiPicker = ({
  values,
  onChange,
  display,
  ...common
}: Common & {
  values: string[];
  onChange: (values: string[]) => void;
  display?: ReactNode;
}) => {
  const picked = common.options.filter((option) => values.includes(option.value));

  return (
    <Popover>
      <Trigger {...common}>
        {display ??
          (picked.length ? (
            <span className="flex min-w-0 items-center gap-3 overflow-hidden">
              {picked.map((option) => (
                <span key={option.value} className="flex min-w-0 shrink-0 items-center gap-1.5">
                  <Decor>{option.icon}</Decor>
                  <span className="truncate">{option.label}</span>
                </span>
              ))}
            </span>
          ) : (
            <span className="truncate text-muted-foreground">{common.placeholder}</span>
          ))}
      </Trigger>
      <Content variant={common.variant}>
        <PickerList
          {...common}
          selected={(candidate) => values.includes(candidate)}
          onSelect={(next) =>
            onChange(
              values.includes(next) ? values.filter((value) => value !== next) : [...values, next],
            )
          }
        />
      </Content>
    </Popover>
  );
};
