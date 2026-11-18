import { IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, type TRelationTabProps, useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { RecordRow, RecordRows } from '~/components/RecordRows.tsx';
import { useMe } from '~/lib/me.ts';
import { STATUS_TYPE_COLORS, STATUS_TYPE_LABELS } from '~/lib/types.ts';
import { useLive } from '~/lib/live.ts';
import { orpc } from '~/orpc.ts';
import { addOperationStyles } from '~/pluginStyles.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { TaskRecordRow } from '@/tasks/TaskRecordRow.tsx';

// Drawn on core's records, outside Operation's pages, so they bring Operation's styles.
addOperationStyles();

/** The latest records a tab shows; Operation's lists have the rest. */
const LIMIT = 30;

const hasContacts = ({ customerIds, companyIds }: TRelationTabProps) =>
  customerIds.length > 0 || companyIds.length > 0;

/** Add, starting a record of the tab's first customer and company. */
const AddButton = ({
  contentType,
  label,
  customerIds,
  companyIds,
}: Pick<TRelationTabProps, 'customerIds' | 'companyIds'> & {
  contentType: string;
  label: string;
}) => {
  const { openNew } = useOpenRecord();

  return (
    <Button
      variant="ghost"
      size="sm"
      className="self-start"
      onClick={() =>
        openNew(contentType, {
          customerId: customerIds[0] ?? null,
          companyId: companyIds[0] ?? null,
        })
      }
    >
      <IconPlus />
      {label}
    </Button>
  );
};

/**
 * "Tasks" on a customer, a company or another plugin's record: the tasks of its customers and
 * companies, newest first. A task opens on top in the same panel; Add starts one for them.
 */
export const TasksTab = (props: TRelationTabProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { customerIds, companyIds } = props;

  useLive(['tasks'], [orpc.tasks.list.key()]);

  const tasks = useQuery({
    ...orpc.tasks.list.queryOptions({
      input: { customerIds, companyIds, limit: LIMIT, sort: 'created' },
    }),
    enabled: hasContacts(props),
  });

  const items = tasks.data?.items ?? [];

  return (
    <div className="flex flex-col gap-1 p-1">
      <RecordRows
        loading={hasContacts(props) && tasks.isPending}
        error={tasks.error}
        empty={!items.length}
      >
        {items.map((task) => (
          <TaskRecordRow key={task.id} task={task} />
        ))}
      </RecordRows>
      {me.can('task.create') && (
        <AddButton
          contentType={TASK_TYPE}
          label={t('add-task', 'Add task')}
          customerIds={customerIds}
          companyIds={companyIds}
        />
      )}
    </div>
  );
};

/**
 * "Projects" on a customer, a company or another plugin's record: the projects of its customers
 * and companies, newest first. A project opens on top in the same panel; Add starts one for them.
 */
export const ProjectsTab = (props: TRelationTabProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const format = useFormat();
  const { open } = useOpenRecord();
  const { customerIds, companyIds } = props;

  useLive(['projects'], [orpc.projects.list.key()]);

  const projects = useQuery({
    ...orpc.projects.list.queryOptions({
      input: { customerIds, companyIds, limit: LIMIT, sort: 'createdAt' },
    }),
    enabled: hasContacts(props),
  });

  const items = projects.data?.items ?? [];

  return (
    <div className="flex flex-col gap-1 p-1">
      <RecordRows
        loading={hasContacts(props) && projects.isPending}
        error={projects.error}
        empty={!items.length}
      >
        {items.map((project) => (
          <RecordRow
            key={project.id}
            onOpen={() => open({ contentType: PROJECT_TYPE, contentId: project.id })}
            icon={
              <StatusIcon
                type={project.status}
                color={STATUS_TYPE_COLORS[project.status]}
                className="size-3.5"
              />
            }
            name={project.name}
            status={t(...(STATUS_TYPE_LABELS[project.status] ?? ['', '']))}
            date={project.targetDate ? format.date(project.targetDate) : ''}
          />
        ))}
      </RecordRows>
      {me.can('project.create') && (
        <AddButton
          contentType={PROJECT_TYPE}
          label={t('add-project', 'Add project')}
          customerIds={customerIds}
          companyIds={companyIds}
        />
      )}
    </div>
  );
};
