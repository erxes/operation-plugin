import { IconInbox, IconLink, IconPlus, IconSquareCheck } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { type TRelationTabProps, useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { RecordRow, RecordRows } from '~/components/RecordRows.tsx';
import { useMe } from '~/lib/me.ts';
import { STATUS_TYPE_COLORS, STATUS_TYPE_LABELS } from '~/lib/types.ts';
import { useLive } from '~/lib/live.ts';
import { orpc, statusOf } from '~/orpc.ts';
import { addOperationStyles } from '~/pluginStyles.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { TaskRecordRow } from '@/tasks/TaskRecordRow.tsx';
import { TRIAGE_TYPE } from '@/triages/record/triageRecord.ts';
import { contactField, PROJECT_CONNECT_TYPE, TASK_CONNECT_TYPE } from './connect/connectRecord.ts';
import {
  type NewChoice,
  NewMenu,
  RelationSection,
  SectionButton,
  UnlinkButton,
} from './RelationSection.tsx';
import { useUnlink } from './useUnlink.tsx';

// Drawn on core's records, outside Operation's pages, so they bring Operation's styles.
addOperationStyles();

/** The latest records a tab shows; Operation's lists have the rest. */
const LIMIT = 30;

const hasContacts = ({ customerIds, companyIds }: TRelationTabProps) =>
  customerIds.length > 0 || companyIds.length > 0;

/** What a new record starts with: the tab's first customer and company. */
const newDefaults = ({ customerIds, companyIds }: TRelationTabProps) => ({
  customerId: customerIds[0] ?? null,
  companyId: companyIds[0] ?? null,
});

/** The contact's triage requests still waiting for review; shown only when there are some. */
const TriageSection = (props: TRelationTabProps) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const { open } = useOpenRecord();
  const field = contactField(props.contentType);

  useLive(['triages'], [orpc.triages.list.key()]);

  const triages = useQuery(
    orpc.triages.list.queryOptions({
      input:
        field === 'customerId'
          ? { customerId: props.contentId, limit: LIMIT }
          : { companyId: props.contentId, limit: LIMIT },
    }),
  );

  const items = triages.data?.items ?? [];

  // A member who may not view triage sees only their tasks.
  if (!items.length && (!triages.error || statusOf(triages.error) === 403)) return null;

  return (
    <RelationSection title={t('triages', 'Triages')} count={triages.data?.totalCount}>
      <RecordRows loading={false} error={triages.error} empty={false}>
        {items.map((triage) => (
          <RecordRow
            key={triage.id}
            onOpen={() => open({ contentType: TRIAGE_TYPE, contentId: triage.id })}
            icon={<IconInbox aria-hidden="true" className="size-3.5 text-muted-foreground" />}
            name={triage.name}
            status={t('awaiting-review', 'Awaiting review')}
            date={format.date(triage.createdAt)}
          />
        ))}
      </RecordRows>
    </RelationSection>
  );
};

/** The contact's tasks, newest first, with Connect, New (a task or a triage) and Unlink. */
const TaskSection = (props: TRelationTabProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { openNew } = useOpenRecord();
  const { customerIds, companyIds, contentType, contentId } = props;
  const field = contactField(contentType);
  const { unlink, unlinking } = useUnlink('task', field, contentId);
  const canLink = me.can('task.update');

  useLive(['tasks'], [orpc.tasks.list.key()]);

  const tasks = useQuery({
    ...orpc.tasks.list.queryOptions({
      input: { customerIds, companyIds, limit: LIMIT, sort: 'created' },
    }),
    enabled: hasContacts(props),
  });

  const items = tasks.data?.items ?? [];

  const choices: NewChoice[] = [
    me.can('task.create') && {
      key: 'task',
      icon: <IconSquareCheck />,
      label: t('task', 'Task'),
      onSelect: () => openNew(TASK_TYPE, newDefaults(props)),
    },
    me.can('triage.create') && {
      key: 'triage',
      icon: <IconInbox />,
      label: t('triage', 'Triage'),
      onSelect: () => openNew(TRIAGE_TYPE, newDefaults(props)),
    },
  ].filter((choice) => choice !== false);

  return (
    <RelationSection
      title={t('tasks', 'Tasks')}
      count={tasks.data?.totalCount}
      actions={
        <>
          {canLink && (
            <SectionButton
              label={t('connect-task', 'Connect task')}
              text={t('connect', 'Connect')}
              icon={<IconLink />}
              onClick={() => openNew(TASK_CONNECT_TYPE, { contentType, contentId })}
            />
          )}
          <NewMenu choices={choices} />
        </>
      }
    >
      <RecordRows
        loading={hasContacts(props) && tasks.isPending}
        error={tasks.error}
        empty={!items.length}
      >
        {items.map((task) => (
          <TaskRecordRow
            key={task.id}
            task={task}
            action={
              canLink &&
              task[field] === contentId && (
                <UnlinkButton
                  label={t('unlink-name', 'Unlink {{name}}', { name: task.name })}
                  pending={unlinking === task.id}
                  onUnlink={() => unlink(task.id, task.name)}
                />
              )
            }
          />
        ))}
      </RecordRows>
    </RelationSection>
  );
};

/**
 * "Tasks & triages" on a customer or a company: their tasks, then their requests waiting for
 * review. A record opens on top in the same panel.
 */
export const TasksTab = (props: TRelationTabProps) => (
  <div className="flex flex-col gap-2 p-1">
    <TaskSection {...props} />
    <TriageSection {...props} />
  </div>
);

/**
 * "Projects" on a customer or a company: their projects, newest first. A project opens on top in
 * the same panel; Connect links an existing one, New starts one and Unlink takes one off.
 */
export const ProjectsTab = (props: TRelationTabProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const format = useFormat();
  const { open, openNew } = useOpenRecord();
  const { customerIds, companyIds, contentType, contentId } = props;
  const field = contactField(contentType);
  const { unlink, unlinking } = useUnlink('project', field, contentId);
  const canLink = me.can('project.update');

  useLive(['projects'], [orpc.projects.list.key()]);

  const projects = useQuery({
    ...orpc.projects.list.queryOptions({
      input: { customerIds, companyIds, limit: LIMIT, sort: 'createdAt' },
    }),
    enabled: hasContacts(props),
  });

  const items = projects.data?.items ?? [];

  return (
    <div className="flex flex-col p-1">
      <RelationSection
        title={t('projects', 'Projects')}
        count={projects.data?.totalCount}
        actions={
          <>
            {canLink && (
              <SectionButton
                label={t('connect-project', 'Connect project')}
                text={t('connect', 'Connect')}
                icon={<IconLink />}
                onClick={() => openNew(PROJECT_CONNECT_TYPE, { contentType, contentId })}
              />
            )}
            {me.can('project.create') && (
              <SectionButton
                label={t('new-project', 'New project')}
                text={t('new', 'New')}
                icon={<IconPlus />}
                onClick={() => openNew(PROJECT_TYPE, newDefaults(props))}
              />
            )}
          </>
        }
      >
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
              action={
                canLink &&
                project[field] === contentId && (
                  <UnlinkButton
                    label={t('unlink-name', 'Unlink {{name}}', { name: project.name })}
                    pending={unlinking === project.id}
                    onUnlink={() => unlink(project.id, project.name)}
                  />
                )
              }
            />
          ))}
        </RecordRows>
      </RelationSection>
    </div>
  );
};
