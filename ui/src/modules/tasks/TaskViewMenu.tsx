import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { Button, DropdownMenu, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { type Display, type Grouping, type Order, useTaskView } from './useTaskView.ts';
import { GROUPINGS, ORDERS } from './useTaskSearch.ts';

/** One radio list of the menu: what it sets and the values it offers. */
const Choice = <Value extends string>({
  label,
  value,
  values,
  names,
  onChange,
}: {
  label: string;
  value: Value;
  values: readonly Value[];
  names: Record<Value, string>;
  onChange: (value: Value) => void;
}) => (
  <DropdownMenu.Group aria-label={label}>
    <DropdownMenu.Label>{label}</DropdownMenu.Label>
    <DropdownMenu.RadioGroup
      value={value}
      onValueChange={(next: string) => {
        const picked = values.find((each) => each === next);

        if (picked) onChange(picked);
      }}
    >
      {values.map((each) => (
        <DropdownMenu.RadioItem key={each} value={each}>
          {names[each]}
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  </DropdownMenu.Group>
);

/**
 * The view options in the list's bar, as Linear's: grouping, sub-grouping (a list only) and
 * ordering. A board always has columns, so it offers no "No grouping".
 */
export const TaskViewMenu = ({ display }: { display: Display }) => {
  const { t } = useTranslation('operation');
  const view = useTaskView(display);
  const label = t('view-options', 'View options');

  const groupNames: Record<Grouping, string> = {
    status: t('group-status', 'Status'),
    assignee: t('group-assignee', 'Assignee'),
    priority: t('group-priority', 'Priority'),
    project: t('group-project', 'Project'),
    cycle: t('group-cycle', 'Cycle'),
    none: t('group-none', 'No grouping'),
  };

  const orderNames: Record<Order, string> = {
    priority: t('sort-priority', 'Priority'),
    manual: t('sort-manual', 'Manual'),
    status: t('sort-status', 'Status'),
    updated: t('sort-updated', 'Last updated'),
    created: t('sort-created', 'Newest'),
  };

  const groupings = display === 'board' ? GROUPINGS.filter((each) => each !== 'none') : GROUPINGS;
  const grouped = display === 'list' || display === 'board';

  return (
    <DropdownMenu>
      <IconTip label={label}>
        <DropdownMenu.Trigger
          render={<Button variant="ghost" size="icon" tone="muted" aria-label={label} />}
        >
          <IconAdjustmentsHorizontal className="size-4" />
        </DropdownMenu.Trigger>
      </IconTip>
      <DropdownMenu.Content align="end" className="w-52">
        {grouped && (
          <>
            <Choice
              label={t('grouping', 'Grouping')}
              value={view.group}
              values={groupings}
              names={groupNames}
              onChange={view.setGroup}
            />
            <DropdownMenu.Separator />
          </>
        )}
        {display === 'list' && view.group !== 'none' && (
          <>
            <Choice
              label={t('sub-grouping', 'Sub-grouping')}
              value={view.sub}
              values={GROUPINGS.filter((each) => each !== view.group)}
              names={groupNames}
              onChange={view.setSub}
            />
            <DropdownMenu.Separator />
          </>
        )}
        <Choice
          label={t('ordering', 'Ordering')}
          value={view.sort}
          values={ORDERS}
          names={orderNames}
          onChange={view.setSort}
        />
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
