import {
  IconBriefcase,
  IconInbox,
  IconLink,
  IconPlus,
  IconClipboardText,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { type TRelationTabProps, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordRows } from '~/components/RecordRows.tsx';
import { useMe } from '~/lib/me.ts';
import { useMembers } from '~/lib/members.ts';
import { useLive } from '~/lib/live.ts';
import { orpc, statusOf } from '~/orpc.ts';
import { addOperationStyles } from '~/pluginStyles.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { ProjectRecordRow } from '@/projects/ProjectRecordRow.tsx';
import { TaskRecordRow } from '@/tasks/TaskRecordRow.tsx';
import { REQUEST_TYPE } from '@/triages/record/triageRecord.ts';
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

/**
 * The contact's requests waiting in triage: tasks the team hasn't accepted yet, so out of the
 * tasks above. Shown only when there are some.
 */
const RequestSection = (props: TRelationTabProps) => {
  const { t } = useTranslation('operation');
  const { customerIds, companyIds } = props;

  useLive(['tasks'], [orpc.tasks.triage.key()]);

  const requests = useQuery({
    ...orpc.tasks.triage.queryOptions({ input: { customerIds, companyIds, limit: LIMIT } }),
    enabled: hasContacts(props),
  });

  const items = requests.data?.items ?? [];

  // A member who may not view triage sees only the tasks.
  if (!items.length && (!requests.error || statusOf(requests.error) === 403)) return null;

  return (
    <RelationSection
      icon={<IconInbox />}
      title={t('requests', 'Requests')}
      count={requests.data?.totalCount}
    >
      <RecordRows loading={false} error={requests.error} empty={false}>
        {items.map((task) => (
          <TaskRecordRow key={task.id} task={task} assignee={undefined} />
        ))}
      </RecordRows>
    </RelationSection>
  );
};

/** The contact's tasks, open ones first, with Connect, New (a task or a request) and Unlink. */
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
      input: { customerIds, companyIds, limit: LIMIT, sort: 'status' },
    }),
    enabled: hasContacts(props),
  });

  const items = tasks.data?.items ?? [];
  const members = useMembers(items.map((task) => task.assigneeId));

  const choices: NewChoice[] = [
    me.can('task.create') && {
      key: 'task',
      icon: <IconClipboardText />,
      label: t('task', 'Task'),
      onSelect: () => openNew(TASK_TYPE, newDefaults(props)),
    },
    me.can('triage.create') && {
      key: 'request',
      icon: <IconInbox />,
      label: t('request', 'Request'),
      onSelect: () => openNew(REQUEST_TYPE, newDefaults(props)),
    },
  ].filter((choice) => choice !== false);

  return (
    <RelationSection
      icon={<IconClipboardText />}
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
            assignee={members.get(task.assigneeId ?? '')}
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
 * "Tasks & requests" on a customer or a company: their tasks, then their requests waiting in
 * triage. A task opens on top in the same panel.
 */
export const TasksTab = (props: TRelationTabProps) => (
  <div className="flex flex-col gap-2 p-1">
    <TaskSection {...props} />
    <RequestSection {...props} />
  </div>
);

/**
 * "Projects" on a customer or a company: their projects, open ones first. A project opens on top in
 * the same panel; Connect links an existing one, New starts one and Unlink takes one off.
 */
export const ProjectsTab = (props: TRelationTabProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { openNew } = useOpenRecord();
  const { customerIds, companyIds, contentType, contentId } = props;
  const field = contactField(contentType);
  const { unlink, unlinking } = useUnlink('project', field, contentId);
  const canLink = me.can('project.update');

  useLive(['projects'], [orpc.projects.list.key()]);

  const projects = useQuery({
    ...orpc.projects.list.queryOptions({
      input: { customerIds, companyIds, limit: LIMIT, sort: 'status' },
    }),
    enabled: hasContacts(props),
  });

  const items = projects.data?.items ?? [];
  const leads = useMembers(items.map((project) => project.leadId));

  return (
    <div className="flex flex-col p-1">
      <RelationSection
        icon={<IconBriefcase />}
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
            <ProjectRecordRow
              key={project.id}
              project={project}
              lead={leads.get(project.leadId ?? '')}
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
