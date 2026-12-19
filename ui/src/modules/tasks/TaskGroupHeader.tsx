import { IconChevronDown, IconChevronRight, IconPlus } from '@tabler/icons-react';
import { Button, Checkbox, cn, RecordList } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { defaultsOf, type GroupDefaults, type TaskGroup } from './taskGroups.tsx';

/** Picks or drops every loaded row of a group; shows on hover until something is picked. */
const GroupCheckbox = ({ label, ids }: { label: string; ids: string[] }) => {
  const { t } = useTranslation('operation');
  const selection = RecordList.useSelection();
  const picked = ids.filter((id) => selection.has(id)).length;

  return (
    <span
      className={cn(
        'flex h-9 w-8 shrink-0 items-center justify-center',
        !picked &&
          'opacity-0 group-hover/list-row:opacity-100 group-focus-within/list-row:opacity-100',
      )}
    >
      <Checkbox
        checked={picked > 0 && picked === ids.length}
        indeterminate={picked > 0 && picked < ids.length}
        disabled={!ids.length}
        aria-label={t('select-all-in', 'Select all in {{group}}', { group: label })}
        onCheckedChange={() => selection.toggleAll(ids)}
      />
    </span>
  );
};

/** A group's or sub-group's header: folds it away, picks its rows, starts a task in it. */
export const GroupHeader = ({
  group,
  ids,
  open,
  nested,
  panelId,
  onToggle,
  onCreate,
}: {
  group: TaskGroup;
  ids: string[];
  open: boolean;
  nested: boolean;
  panelId: string;
  onToggle: () => void;
  onCreate?: (defaults: GroupDefaults) => void;
}) => {
  const { t } = useTranslation('operation');
  const defaults = defaultsOf(group.filter);

  return (
    <div
      className={cn(
        'group/list-row sticky z-10 flex h-9 items-center gap-1 border-b px-2 text-xs font-medium',
        nested ? 'top-9 bg-background pl-6' : 'top-0 bg-muted',
      )}
    >
      <GroupCheckbox label={group.name} ids={ids} />
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
      >
        {open ? <IconChevronDown aria-hidden /> : <IconChevronRight aria-hidden />}
        {group.icon}
        {group.name}
        <span className="text-muted-foreground tabular-nums">{group.total}</span>
      </Button>
      {onCreate && defaults && (
        <span className="ml-auto flex items-center">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('new-task-in', 'New task in {{name}}', { name: group.name })}
            onClick={() => onCreate(defaults)}
          >
            <IconPlus />
          </Button>
        </span>
      )}
    </div>
  );
};
