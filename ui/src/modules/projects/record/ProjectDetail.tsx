import {
  IconBuilding,
  IconCalendar,
  IconCalendarDue,
  IconCircleCheck,
  IconFlag,
  IconTags,
  IconUser,
  IconUsers,
  IconUsersGroup,
  IconUsersPlus,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  DateField,
  PanelDescriptionField,
  PanelField,
  PanelSection,
  Spinner,
  type TRecordSlotProps,
  usePanelExpanded,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ContactPicker } from '~/components/ContactPicker.tsx';
import { MemberField, MembersPicker } from '~/components/MemberPicker.tsx';
import { MultiPicker } from '~/components/Picker.tsx';
import { PriorityPicker, TagsPicker } from '~/components/pickers.tsx';
import { ProjectStatusPicker } from '~/components/projectPickers.tsx';
import { RecordMeta } from '~/components/RecordMeta.tsx';
import { ErrorState } from '~/components/States.tsx';
import { fromIsoDay, isoDayOf } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import type { Project, ProjectChanges } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { useProject, useProjectSave } from './projectRecord.ts';

type RowsProps = {
  project: Project;
  save: (changes: ProjectChanges) => void;
  disabled: boolean;
};

// Laid out as the task's Detail tab: small headed groups of rows, each value saved as it
// changes, then the description across the panel.

/** Status, priority, lead and the two dates: where the project stands. */
const StateRows = ({ project, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <PanelSection title={t('general', 'General')} nested>
      <PanelField label={t('status', 'Status')} icon={IconCircleCheck}>
        <ProjectStatusPicker
          variant="cell"
          disabled={disabled}
          value={project.status}
          onChange={(status) => save({ status })}
        />
      </PanelField>
      <PanelField label={t('priority', 'Priority')} icon={IconFlag}>
        <PriorityPicker
          variant="cell"
          disabled={disabled}
          value={project.priority}
          onChange={(priority) => save({ priority: priority ?? 0 })}
        />
      </PanelField>
      <PanelField label={t('lead', 'Lead')} icon={IconUser}>
        <MemberField
          disabled={disabled}
          label={t('lead', 'Lead')}
          none={t('no-lead', 'No lead')}
          value={project.leadId}
          onChange={(leadId) => save({ leadId })}
        />
      </PanelField>
      <PanelField label={t('start-date', 'Start date')} icon={IconCalendar}>
        <DateField
          aria-label={t('start-date', 'Start date')}
          variant="cell"
          disabled={disabled}
          value={isoDayOf(project.startDate)}
          onSave={(day) => save({ startDate: fromIsoDay(day) })}
          placeholder={t('set-date', 'Set date')}
        />
      </PanelField>
      <PanelField label={t('target-date', 'Target date')} icon={IconCalendarDue}>
        <DateField
          aria-label={t('target-date', 'Target date')}
          variant="cell"
          disabled={disabled}
          value={isoDayOf(project.targetDate)}
          onSave={(day) => save({ targetDate: fromIsoDay(day) })}
          placeholder={t('set-date', 'Set date')}
        />
      </PanelField>
    </PanelSection>
  );
};

/** Its teams, the people in it and its tags: who the project belongs to. */
const PeopleRows = ({ project, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  return (
    <PanelSection title={t('planning', 'Planning')} nested>
      <PanelField label={t('teams', 'Teams')} icon={IconUsersGroup}>
        <MultiPicker
          variant="cell"
          disabled={disabled}
          label={t('teams', 'Teams')}
          values={project.teamIds}
          onChange={(teamIds) => teamIds.length > 0 && save({ teamIds })}
          options={(teams.data ?? []).map((team) => ({ value: team.id, label: team.name }))}
        />
      </PanelField>
      <PanelField label={t('members', 'Members')} icon={IconUsersPlus}>
        <MembersPicker
          variant="cell"
          disabled={disabled}
          label={t('members', 'Members')}
          placeholder={t('none', 'None')}
          values={project.memberIds}
          onChange={(memberIds) => save({ memberIds })}
        />
      </PanelField>
      <PanelField label={t('tags', 'Tags')} icon={IconTags}>
        <TagsPicker
          variant="cell"
          disabled={disabled}
          values={project.tagIds}
          onChange={(tagIds) => save({ tagIds })}
        />
      </PanelField>
    </PanelSection>
  );
};

/** The customer and company the project is for, each opening in core's panel. */
const ContactRows = ({ project, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <PanelSection title={t('contacts', 'Contacts')} nested>
      <PanelField label={t('customer', 'Customer')} icon={IconUsers} cell={false}>
        <ContactPicker
          kind="customer"
          disabled={disabled}
          value={project.customerId}
          onChange={(customerId) => save({ customerId })}
        />
      </PanelField>
      <PanelField label={t('company', 'Company')} icon={IconBuilding} cell={false}>
        <ContactPicker
          kind="company"
          disabled={disabled}
          value={project.companyId}
          onChange={(companyId) => save({ companyId })}
        />
      </PanelField>
    </PanelSection>
  );
};

/** The project's description, saved when you leave it. */
const Description = ({ project, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <PanelDescriptionField
      label={t('description', 'Description')}
      value={project.description ?? ''}
      scope={`operation-project.${project.id}.description`}
      readonly={disabled}
      onSave={(description) => save({ description })}
    />
  );
};

/** The Description tab, on the project's own page: the description with the page's width. */
export const ProjectDescriptionTab = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { project, error, retry } = useProject(contentId);
  const { save } = useProjectSave(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!project) return <Spinner />;

  return (
    <div className="p-3">
      <Description project={project} save={save} disabled={!me.can('project.update')} />
    </div>
  );
};

/**
 * The Detail tab: the project's fields as core draws a customer's. On the project's own page the
 * description moves to its own tab.
 */
export const ProjectDetail = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const expanded = usePanelExpanded();
  const { project, error, retry } = useProject(contentId);
  const { save } = useProjectSave(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!project) return <Spinner />;

  const rows = { project, save, disabled: !me.can('project.update') };

  return (
    <div className="flex flex-col gap-4 p-3">
      <StateRows {...rows} />
      <PeopleRows {...rows} />
      <ContactRows {...rows} />
      {!expanded && <Description {...rows} />}
      <RecordMeta
        createdBy={project.createdBy}
        createdAt={project.createdAt}
        updatedAt={project.updatedAt}
      />
    </div>
  );
};
