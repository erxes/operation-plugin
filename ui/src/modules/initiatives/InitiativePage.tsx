import {
  IconCalendarDue,
  IconCircleCheck,
  IconPlus,
  IconTargetArrow,
  IconTrash,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  DateField,
  Input,
  PageContainer,
  PageHeader,
  PanelField,
  Spinner,
  Textarea,
  useConfirm,
} from 'erxes-ui';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { MemberField } from '~/components/MemberPicker.tsx';
import { Picker } from '~/components/Picker.tsx';
import { ProgressSummary } from '~/components/Progress.tsx';
import { HealthMark, ProjectStatusIcon } from '~/components/projectIcons.tsx';
import { RecordRows } from '~/components/RecordRows.tsx';
import { ErrorState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { fromIsoDay, isoDayOf } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { useMembers } from '~/lib/members.ts';
import type { Initiative, InitiativeChanges } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { ProjectRecordRow } from '@/projects/ProjectRecordRow.tsx';
import { isInitiativeStatus, useInitiativeStatusOptions } from './initiativeStatus.tsx';
import { useInitiative, useInitiativeChanges, useInitiativeProjects } from './useInitiatives.ts';

/** A project to add: active ones by name, those already in it left out. */
const AddProject = ({ initiative, inIt }: { initiative: Initiative; inIt: Set<string> }) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search);
  const { addProjects } = useInitiativeChanges();

  const found = useQuery(
    orpc.projects.list.queryOptions({
      input: { search: deferred || undefined, active: true, limit: 50 },
    }),
  );

  const options = (found.data?.items ?? [])
    .filter((project) => !inIt.has(project.id))
    .map((project) => ({
      value: project.id,
      label: project.name,
      icon: <ProjectStatusIcon status={project.status} />,
    }));

  return (
    <Picker
      variant="ghost"
      label={t('add-project', 'Add project')}
      value={null}
      display={
        <>
          <IconPlus className="size-4" aria-hidden />
          {t('add-project', 'Add project')}
        </>
      }
      options={options}
      onSearch={setSearch}
      onChange={(projectId) =>
        projectId && addProjects.mutate({ id: initiative.id, projectIds: [projectId] })
      }
    />
  );
};

/** The initiative's projects, each opening in the panel, with a button to take it out. */
const Projects = ({ initiative, canEdit }: { initiative: Initiative; canEdit: boolean }) => {
  const { t } = useTranslation('operation');
  const projects = useInitiativeProjects(initiative.id);
  const items = projects.data?.items ?? [];
  const leads = useMembers(items.map((project) => project.leadId));
  const { removeProject } = useInitiativeChanges();

  return (
    <section aria-labelledby="operation-initiative-projects" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 id="operation-initiative-projects" className="text-sm font-semibold">
          {t('projects', 'Projects')}
        </h2>
        {canEdit && <AddProject initiative={initiative} inIt={new Set(items.map((p) => p.id))} />}
      </div>
      <RecordRows loading={projects.isPending} error={projects.error} empty={!items.length}>
        {items.map((project) => (
          <ProjectRecordRow
            key={project.id}
            project={project}
            lead={leads.get(project.leadId ?? '')}
            action={
              canEdit && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={t('remove-from-initiative', 'Take {{name}} out', {
                    name: project.name,
                  })}
                  onClick={() => removeProject.mutate({ id: initiative.id, projectId: project.id })}
                >
                  <IconX className="size-4" />
                </Button>
              )
            }
          />
        ))}
      </RecordRows>
    </section>
  );
};

/** Status, owner and target date, each saved as it changes. */
const Fields = ({
  initiative,
  save,
  disabled,
}: {
  initiative: Initiative;
  save: (changes: InitiativeChanges) => void;
  disabled: boolean;
}) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex flex-col gap-1">
      <PanelField label={t('status', 'Status')} icon={IconCircleCheck}>
        <Picker
          variant="cell"
          label={t('status', 'Status')}
          disabled={disabled}
          value={initiative.status}
          options={useInitiativeStatusOptions()}
          onChange={(status) => isInitiativeStatus(status) && save({ status })}
        />
      </PanelField>
      <PanelField label={t('owner', 'Owner')} icon={IconUser}>
        <MemberField
          disabled={disabled}
          label={t('owner', 'Owner')}
          none={t('no-owner', 'No owner')}
          value={initiative.ownerId}
          onChange={(ownerId) => save({ ownerId })}
        />
      </PanelField>
      <PanelField label={t('target-date', 'Target date')} icon={IconCalendarDue}>
        <DateField
          aria-label={t('target-date', 'Target date')}
          variant="cell"
          disabled={disabled}
          value={isoDayOf(initiative.targetDate)}
          onSave={(day) => save({ targetDate: fromIsoDay(day) })}
          placeholder={t('set-date', 'Set date')}
        />
      </PanelField>
    </div>
  );
};

/** Name and description, saved when the field is left. */
const Text = ({
  initiative,
  save,
  disabled,
}: {
  initiative: Initiative;
  save: (changes: InitiativeChanges) => void;
  disabled: boolean;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <Input
        aria-label={t('initiative-name', 'Initiative name')}
        variant="flush"
        text="title"
        maxLength={500}
        disabled={disabled}
        defaultValue={initiative.name}
        onBlur={(event) => {
          const name = event.target.value.trim();

          if (name && name !== initiative.name) save({ name });
        }}
      />
      <Textarea
        aria-label={t('description', 'Description')}
        placeholder={t('initiative-description', 'What is the goal, and how will you know?')}
        rows={3}
        maxLength={200_000}
        disabled={disabled}
        defaultValue={initiative.description ?? ''}
        onBlur={(event) => {
          const description = event.target.value.trim() || null;

          if (description !== initiative.description) save({ description });
        }}
      />
    </>
  );
};

/** An initiative's page: what it is for, where it stands and its projects. */
export const InitiativePage = () => {
  const { t } = useTranslation('operation');
  const { initiativeId = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const initiative = useInitiative(initiativeId);
  const { update, remove } = useInitiativeChanges(() => void navigate(paths.initiatives));
  const canEdit = me.can('project.update');

  if (initiative.error) {
    return <ErrorState error={initiative.error} retry={() => void initiative.refetch()} />;
  }

  if (!initiative.data) return <Spinner />;

  const current = initiative.data;
  const save = (changes: InitiativeChanges) => update.mutate({ id: current.id, ...changes });

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('initiatives', 'Initiatives'),
                to: paths.initiatives,
                icon: IconTargetArrow,
              },
              { label: current.name, to: paths.initiative(current.id) },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          {me.can('project.remove') && (
            <Button
              variant="ghost"
              onClick={() =>
                void confirm({
                  message: t('remove-initiative-confirm', 'Delete {{name}}? Its projects stay.', {
                    name: current.name,
                  }),
                }).then(() => remove.mutate({ id: current.id }))
              }
            >
              <IconTrash />
              {t('delete', 'Delete')}
            </Button>
          )}
        </PageHeader.End>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
          <Text key={current.id} initiative={current} save={save} disabled={!canEdit} />
          <Fields initiative={current} save={save} disabled={!canEdit} />
          <section aria-labelledby="operation-initiative-progress" className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 id="operation-initiative-progress" className="text-sm font-semibold">
                {t('progress', 'Progress')}
              </h2>
              {current.health && <HealthMark health={current.health} label />}
            </div>
            <ProgressSummary progress={current.progress} />
          </section>
          <Projects initiative={current} canEdit={canEdit} />
        </div>
      </div>
    </PageContainer>
  );
};
