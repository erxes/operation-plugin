import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { DateField } from '../components/DateField.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import { MultiPicker } from '../components/Picker.tsx';
import { PriorityPicker, ProjectStatusPicker, TagsPicker } from '../components/pickers.tsx';
import { PropertyRow } from '../components/PropertyRow.tsx';
import type { Project, ProjectChanges } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** The side panel's pickers; each change saves at once. */
export const ProjectProperties = ({
  project,
  save,
}: {
  project: Project;
  save: (changes: ProjectChanges) => void;
}) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  return (
    <div className="flex flex-col gap-1.5">
      <PropertyRow label={t('status', 'Status')}>
        <ProjectStatusPicker
          variant="ghost"
          className="w-full"
          value={project.status}
          onChange={(status) => save({ status })}
        />
      </PropertyRow>
      <PropertyRow label={t('priority', 'Priority')}>
        <PriorityPicker
          variant="ghost"
          className="w-full"
          value={project.priority}
          onChange={(priority) => save({ priority: priority ?? 0 })}
        />
      </PropertyRow>
      <PropertyRow label={t('lead', 'Lead')}>
        <MemberPicker
          variant="ghost"
          className="w-full"
          label={t('lead', 'Lead')}
          none={t('no-lead', 'No lead')}
          value={project.leadId}
          onChange={(leadId) => save({ leadId })}
        />
      </PropertyRow>
      <PropertyRow label={t('teams', 'Teams')}>
        <MultiPicker
          variant="ghost"
          className="w-full"
          label={t('teams', 'Teams')}
          values={project.teamIds}
          onChange={(teamIds) => teamIds.length > 0 && save({ teamIds })}
          options={(teams.data ?? []).map((team) => ({ value: team.id, label: team.name }))}
        />
      </PropertyRow>
      <PropertyRow label={t('start-date', 'Start date')}>
        <DateField
          value={project.startDate ? new Date(project.startDate) : null}
          onChange={(startDate) => save({ startDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('target-date', 'Target date')}>
        <DateField
          value={project.targetDate ? new Date(project.targetDate) : null}
          onChange={(targetDate) => save({ targetDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('tags', 'Tags')}>
        <TagsPicker
          variant="ghost"
          className="w-full"
          values={project.tagIds}
          onChange={(tagIds) => save({ tagIds })}
        />
      </PropertyRow>
    </div>
  );
};
