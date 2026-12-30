import { DateField, Editor, PanelFormColumns, PanelFormRow, type TDataValue } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberPicker, MembersPicker } from '~/components/MemberPicker.tsx';
import { PriorityPicker, TagsPicker } from '~/components/pickers.tsx';
import { ProjectStatusPicker } from '~/components/projectPickers.tsx';
import { fromIsoDay, isoDayOf } from '~/lib/format.ts';
import { PROJECT_STATUSES, type ProjectStatus } from '~/lib/projectStatus.ts';
import { picker } from '@/tasks/record/TaskDraftRows.tsx';

// The new-project form's rows after the name and teams, as core's draft rows.

export type ProjectDraft = {
  name: string;
  teamIds: string[];
  status: ProjectStatus;
  priority: number;
  leadId: string | null;
  memberIds: string[];
  startDate: Date | null;
  targetDate: Date | null;
  tagIds: string[];
  customerId: string | null;
  companyId: string | null;
  description: string | null;
  /** The project's Data Extensions values by field id, as `projects.create` takes them. */
  propertiesData: Record<string, TDataValue>;
};

export const blankProject = (start: {
  teamId?: string;
  customerId?: string | null;
  companyId?: string | null;
}): ProjectDraft => ({
  name: '',
  teamIds: start.teamId ? [start.teamId] : [],
  status: PROJECT_STATUSES.backlog,
  priority: 0,
  leadId: null,
  memberIds: [],
  startDate: null,
  targetDate: null,
  tagIds: [],
  customerId: start.customerId ?? null,
  companyId: start.companyId ?? null,
  description: null,
  propertiesData: {},
});

type RowsProps = { draft: ProjectDraft; set: (changes: Partial<ProjectDraft>) => void };

/** What the project is about. */
export const DescriptionRow = ({ set }: Pick<RowsProps, 'set'>) => {
  const { t } = useTranslation('operation');
  const description = t('description', 'Description');

  return (
    <PanelFormRow label={description}>
      <Editor
        onChange={(next) => set({ description: next })}
        scope="operation-project-new.description"
        label={description}
        placeholder={t('project-description-hint', 'The goal, and what’s in and out of scope')}
      />
    </PanelFormRow>
  );
};

/** Status, priority, lead and target date: what most projects are given. */
export const StateRows = ({ draft, set }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PanelFormColumns>
        <PanelFormRow label={t('status', 'Status')}>
          <ProjectStatusPicker
            {...picker}
            value={draft.status}
            onChange={(status) => set({ status })}
          />
        </PanelFormRow>
        <PanelFormRow label={t('priority', 'Priority')}>
          <PriorityPicker
            {...picker}
            value={draft.priority}
            onChange={(priority) => set({ priority: priority ?? 0 })}
          />
        </PanelFormRow>
      </PanelFormColumns>
      <PanelFormColumns>
        <PanelFormRow label={t('lead', 'Lead')}>
          <MemberPicker
            {...picker}
            label={t('lead', 'Lead')}
            none={t('no-lead', 'No lead')}
            value={draft.leadId}
            onChange={(leadId) => set({ leadId })}
          />
        </PanelFormRow>
        <PanelFormRow label={t('target-date', 'Target date')}>
          <DateField
            aria-label={t('target-date', 'Target date')}
            value={isoDayOf(draft.targetDate)}
            onSave={(day) => set({ targetDate: fromIsoDay(day) })}
            placeholder={t('none', 'None')}
          />
        </PanelFormRow>
      </PanelFormColumns>
    </>
  );
};

/** Members, start date and tags. */
export const RestRows = ({ draft, set }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PanelFormColumns>
        <PanelFormRow label={t('members', 'Members')}>
          <MembersPicker
            {...picker}
            label={t('members', 'Members')}
            placeholder={t('none', 'None')}
            values={draft.memberIds}
            onChange={(memberIds) => set({ memberIds })}
          />
        </PanelFormRow>
        <PanelFormRow label={t('start-date', 'Start date')}>
          <DateField
            aria-label={t('start-date', 'Start date')}
            value={isoDayOf(draft.startDate)}
            onSave={(day) => set({ startDate: fromIsoDay(day) })}
            placeholder={t('none', 'None')}
          />
        </PanelFormRow>
      </PanelFormColumns>
      <PanelFormRow label={t('tags', 'Tags')}>
        <TagsPicker {...picker} values={draft.tagIds} onChange={(tagIds) => set({ tagIds })} />
      </PanelFormRow>
    </>
  );
};
