import { IconCalendar } from '@tabler/icons-react';
import { DateField, Form, PanelFormRow } from 'erxes-ui';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { fromIsoDay, isoDayOf } from '~/lib/format.ts';
import { MemberPicker } from '~/components/MemberPicker.tsx';
import {
  EstimatePicker,
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
  TagsPicker,
} from '~/components/pickers.tsx';
import { ESTIMATE_TYPES, type Team } from '~/lib/types.ts';
import type { TemplateDraft } from './templateDraft.ts';

/** Status, priority, assignee and estimate: who does it and how big it is. */
const WorkRows = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');
  const { control } = useFormContext<TemplateDraft>();

  return (
    <>
      <Form.Field
        control={control}
        name="statusId"
        render={({ field }) => (
          <PanelFormRow label={t('status', 'Status')}>
            <StatusPicker
              variant="outline"
              className="w-full"
              teamId={team.id}
              value={field.value ?? ''}
              placeholder={t('team-default', 'Team default')}
              onChange={field.onChange}
            />
          </PanelFormRow>
        )}
      />
      <Form.Field
        control={control}
        name="priority"
        render={({ field }) => (
          <PanelFormRow label={t('priority', 'Priority')}>
            <PriorityPicker
              variant="outline"
              className="w-full"
              value={field.value}
              onChange={(priority) => field.onChange(priority ?? 0)}
            />
          </PanelFormRow>
        )}
      />
      <Form.Field
        control={control}
        name="assigneeId"
        render={({ field }) => (
          <PanelFormRow label={t('assignee', 'Assignee')}>
            <MemberPicker
              variant="outline"
              className="w-full"
              teamIds={[team.id]}
              value={field.value}
              onChange={field.onChange}
            />
          </PanelFormRow>
        )}
      />
      {team.estimateType !== ESTIMATE_TYPES.notInUse && (
        <Form.Field
          control={control}
          name="estimatePoint"
          render={({ field }) => (
            <PanelFormRow label={t('estimate', 'Estimate')}>
              <EstimatePicker
                variant="outline"
                className="w-full"
                team={team}
                value={field.value}
                onChange={field.onChange}
              />
            </PanelFormRow>
          )}
        />
      )}
    </>
  );
};

/** Tags, project and milestone: where the task belongs. */
const PlaceRows = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');
  const { control, setValue } = useFormContext<TemplateDraft>();
  const projectId = useWatch({ control, name: 'projectId' });

  return (
    <>
      <Form.Field
        control={control}
        name="tagIds"
        render={({ field }) => (
          <PanelFormRow label={t('tags', 'Tags')}>
            <TagsPicker
              variant="outline"
              className="w-full"
              values={field.value}
              onChange={field.onChange}
            />
          </PanelFormRow>
        )}
      />
      <Form.Field
        control={control}
        name="projectId"
        render={({ field }) => (
          <PanelFormRow label={t('project', 'Project')}>
            <ProjectPicker
              variant="outline"
              className="w-full"
              teamId={team.id}
              value={field.value}
              onChange={(next) => {
                field.onChange(next);
                // A milestone belongs to its project.
                setValue('milestoneId', null, { shouldDirty: true });
              }}
            />
          </PanelFormRow>
        )}
      />
      {projectId && (
        <Form.Field
          control={control}
          name="milestoneId"
          render={({ field }) => (
            <PanelFormRow label={t('milestone', 'Milestone')}>
              <MilestonePicker
                variant="outline"
                className="w-full"
                projectId={projectId}
                value={field.value}
                onChange={field.onChange}
              />
            </PanelFormRow>
          )}
        />
      )}
    </>
  );
};

/** Start and target dates. */
const DateRows = () => {
  const { t } = useTranslation('operation');
  const { control } = useFormContext<TemplateDraft>();

  return (
    <>
      <Form.Field
        control={control}
        name="startDate"
        render={({ field }) => (
          <PanelFormRow label={t('start-date', 'Start date')}>
            <DateField
              aria-label={t('start-date', 'Start date')}
              value={isoDayOf(field.value)}
              onSave={(day) => field.onChange(fromIsoDay(day))}
              placeholder={t('none', 'None')}
            >
              <IconCalendar aria-hidden />
            </DateField>
          </PanelFormRow>
        )}
      />
      <Form.Field
        control={control}
        name="targetDate"
        render={({ field }) => (
          <PanelFormRow label={t('target-date', 'Target date')}>
            <DateField
              aria-label={t('target-date', 'Target date')}
              value={isoDayOf(field.value)}
              onSave={(day) => field.onChange(fromIsoDay(day))}
              placeholder={t('none', 'None')}
            >
              <IconCalendar aria-hidden />
            </DateField>
          </PanelFormRow>
        )}
      />
    </>
  );
};

/** Every default a template sets, as the new-task form asks for it. */
export const TemplateDefaultsSection = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');

  return (
    <Form.Section
      title={t('task-defaults', 'Task defaults')}
      description={t('template-hint', 'New tasks from this template start with what you set here.')}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <WorkRows team={team} />
        <PlaceRows team={team} />
        <DateRows />
      </div>
    </Form.Section>
  );
};
