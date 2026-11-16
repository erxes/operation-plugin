import { IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, type TRelationTabProps, useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../components/icons.tsx';
import { RecordRow, RecordRows } from '../components/RecordRows.tsx';
import { taskRef } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';
import { STATUS_TYPE_LABELS } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { addOperationStyles } from '../pluginStyles.ts';
import { TASK_TYPE } from '../tasks/record/taskRecord.ts';

// Drawn on core's records, outside Operation's pages, so they bring Operation's styles.
addOperationStyles();

/** The latest records a tab shows; Operation's lists have the rest. */
const LIMIT = 30;

const hasContacts = ({ customerIds, companyIds }: TRelationTabProps) =>
  customerIds.length > 0 || companyIds.length > 0;

/**
 * "Tasks" on a customer, a company or another plugin's record: the tasks of its customers and
 * companies, newest first. A task opens on top in the same panel; Add starts one for them.
 */
export const TasksTab = (props: TRelationTabProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const format = useFormat();
  const { open, openNew } = useOpenRecord();
  const { customerIds, companyIds } = props;

  const tasks = useQuery({
    ...orpc.tasks.list.queryOptions({
      input: { customerIds, companyIds, limit: LIMIT, sort: 'created' },
    }),
    enabled: hasContacts(props),
  });

  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));
  const teamName = (id: string) => teams.data?.find((team) => team.id === id)?.name;
  const items = tasks.data?.items ?? [];

  return (
    <div className="flex flex-col gap-1 p-1">
      <RecordRows
        loading={hasContacts(props) && tasks.isPending}
        error={tasks.error}
        empty={!items.length}
      >
        {items.map((task) => (
          <RecordRow
            key={task.id}
            onOpen={() => open({ contentType: TASK_TYPE, contentId: task.id })}
            icon={<StatusIcon type={task.statusType} className="size-3.5" />}
            name={`${taskRef(teamName(task.teamId), task.number)} ${task.name}`}
            status={t(...(STATUS_TYPE_LABELS[task.statusType] ?? ['', '']))}
            date={task.targetDate ? format.date(task.targetDate) : ''}
          />
        ))}
      </RecordRows>
      {me.can('task.create') && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() =>
            openNew(TASK_TYPE, {
              customerId: customerIds[0] ?? null,
              companyId: companyIds[0] ?? null,
            })
          }
        >
          <IconPlus />
          {t('add-task', 'Add task')}
        </Button>
      )}
    </div>
  );
};
