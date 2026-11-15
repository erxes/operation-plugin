import { type Icon, IconForms } from '@tabler/icons-react';
import { cn, Label, RecordTableInlineCell } from 'erxes-ui';
import { type ReactNode, useId } from 'react';

/**
 * One field of a record, as web's record panel draws it: the icon and label,
 * then the value. A `cell` value is a record table cell (click to edit), a
 * little tighter than in a table; others keep their own size.
 */
export const PropertyRow = ({
  label,
  icon: RowIcon = IconForms,
  cell = false,
  children,
}: {
  label: string;
  icon?: Icon;
  cell?: boolean;
  children: ReactNode;
}) => {
  const labelId = useId();

  return (
    <div className="flex min-h-7 items-center gap-x-2">
      <Label id={labelId} variant="muted" className="flex w-24 min-w-0 shrink-0 items-center">
        <RowIcon className="size-3.5 shrink-0" aria-hidden />
        <span className="my-1 block min-w-0 wrap-break-word line-clamp-2">{label}</span>
      </Label>
      <div
        className={cn(
          'relative min-w-0 flex-1',
          cell &&
            'text-xs [&_button:not([role=switch],[data-panel-inline])]:h-7 [&_button:not([role=switch])]:text-xs [&_input]:text-xs',
        )}
      >
        {/* A cell's trigger is named by the label, then its value. */}
        <RecordTableInlineCell.LabelledBy value={labelId}>
          {children}
        </RecordTableInlineCell.LabelledBy>
      </div>
    </div>
  );
};
