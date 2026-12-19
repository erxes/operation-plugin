import { IconClipboardText } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Picker } from '~/components/Picker.tsx';
import { taskRef } from '~/lib/format.ts';
import { orpc } from '~/orpc.ts';
import { useTeamsById } from './useTasks.ts';

/**
 * A task found by name, as "PLA-12 Login page": the last changed first, 20 at a time. `exclude`
 * leaves out the tasks it can't be (the task itself, its sub-tasks).
 */
export const TaskPicker = ({
  label,
  value,
  onChange,
  exclude = [],
  none,
  display,
  disabled,
}: {
  label: string;
  value: string | null;
  onChange: (id: string | null) => void;
  exclude?: string[];
  none?: string;
  display?: ReactNode;
  disabled?: boolean;
}) => {
  const { t } = useTranslation('operation');
  const teams = useTeamsById();
  const [search, setSearch] = useState('');

  const found = useQuery(
    orpc.tasks.list.queryOptions({
      input: { search: search || undefined, sort: 'updated', limit: 20 },
    }),
  );

  // The chosen task shows its name even when the search doesn't find it.
  const chosen = useQuery({
    ...orpc.tasks.get.queryOptions({ input: { id: value ?? '' } }),
    enabled: Boolean(value),
  });

  const tasks = [
    ...(chosen.data ? [chosen.data] : []),
    ...(found.data?.items ?? []).filter((task) => task.id !== chosen.data?.id),
  ].filter((task) => !exclude.includes(task.id));

  return (
    <Picker
      variant="cell"
      label={label}
      value={value}
      onChange={onChange}
      none={none}
      display={display}
      disabled={disabled}
      onSearch={setSearch}
      loading={found.isFetching}
      empty={t('no-tasks-found', 'No tasks found')}
      options={tasks.map((task) => ({
        value: task.id,
        label: `${taskRef(teams.get(task.teamId)?.key, task.number)} ${task.name}`,
        icon: <IconClipboardText />,
      }))}
    />
  );
};
