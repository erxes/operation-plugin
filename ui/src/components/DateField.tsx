import { IconCalendar } from '@tabler/icons-react';
import { Button, DatePicker, Popover, RecordTableInlineCell, useFormat } from 'erxes-ui';
import { useState } from 'react';

/**
 * A date picked from a calendar or typed in, as core's own date cells do: the
 * button shows the date and opens the picker. erxes-ui's single DatePicker on
 * its own is a text box that opens only on Enter.
 */
export const DateField = ({
  value,
  onChange,
  placeholder,
  label,
  variant = 'ghost',
  late = false,
  disabled = false,
}: {
  value: Date | null;
  onChange: (date: Date | null) => void;
  placeholder: string;
  /** What the date is, for screen readers: the button shows only the date. */
  label: string;
  /** `cell` in a record table. */
  variant?: 'ghost' | 'outline' | 'cell';
  /** Shown in red, as a due date that passed. */
  late?: boolean;
  disabled?: boolean;
}) => {
  const format = useFormat();
  const [open, setOpen] = useState(false);

  const shown = (
    <>
      <IconCalendar aria-hidden className={late ? 'text-destructive' : undefined} />
      {value ? (
        <span className={late ? 'truncate text-destructive' : 'truncate'}>
          {format.date(value)}
        </span>
      ) : (
        <span className="truncate text-muted-foreground">{placeholder}</span>
      )}
    </>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {variant === 'cell' ? (
        <RecordTableInlineCell.Trigger aria-label={label} disabled={disabled} empty={!value}>
          {shown}
        </RecordTableInlineCell.Trigger>
      ) : (
        <Popover.Trigger
          aria-label={label}
          disabled={disabled}
          render={<Button variant={variant} size="sm" className="h-8 w-full justify-start" />}
        >
          {shown}
        </Popover.Trigger>
      )}
      <Popover.Content variant="flush" align="start" className="w-auto">
        <DatePicker
          inline
          value={value ?? undefined}
          defaultMonth={value ?? undefined}
          placeholder={placeholder}
          clearable
          allowNull
          onChange={(date) => {
            onChange(date instanceof Date ? date : null);
            setOpen(false);
          }}
        />
      </Popover.Content>
    </Popover>
  );
};
