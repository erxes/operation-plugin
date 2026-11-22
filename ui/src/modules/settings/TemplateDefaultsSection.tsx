import { IconCalendar } from '@tabler/icons-react';
import { DateField, Form } from 'erxes-ui';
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
import { PropertyRow } from '~/components/PropertyRow.tsx';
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
          <PropertyRow label={t('status', 'Status')}>
            <StatusPicker
              variant="ghost"
              teamId={team.id}
              value={field.value ?? ''}
              placeholder={t('team-default', 'Team default')}
              onChange={field.onChange}
            />
          </PropertyRow>
        )}
      />
      <Form.Field
        control={control}
        name="priority"
        render={({ field }) => (
          <PropertyRow label={t('priority', 'Priority')}>
            <PriorityPicker
              variant="ghost"
              value={field.value}
              onChange={(priority) => field.onChange(priority ?? 0)}
            />
          </PropertyRow>
        )}
      />
      <Form.Field
        control={control}
        name="assigneeId"
        render={({ field }) => (
          <PropertyRow label={t('assignee', 'Assignee')}>
            <MemberPicker
              variant="ghost"
              teamIds={[team.id]}
              value={field.value}
              onChange={field.onChange}
            />
          </PropertyRow>
        )}
      />
      {team.estimateType !== ESTIMATE_TYPES.notInUse && (
        <Form.Field
          control={control}
          name="estimatePoint"
          render={({ field }) => (
            <PropertyRow label={t('estimate', 'Estimate')}>
              <EstimatePicker
                variant="ghost"
                team={team}
                value={field.value}
                onChange={field.onChange}
              />
            </PropertyRow>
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
          <PropertyRow label={t('tags', 'Tags')}>
            <TagsPicker variant="ghost" values={field.value} onChange={field.onChange} />
          </PropertyRow>
        )}
      />
      <Form.Field
        control={control}
        name="projectId"
        render={({ field }) => (
          <PropertyRow label={t('project', 'Project')}>
            <ProjectPicker
              variant="ghost"
              teamId={team.id}
              value={field.value}
              onChange={(next) => {
                field.onChange(next);
                // A milestone belongs to its project.
                setValue('milestoneId', null, { shouldDirty: true });
              }}
            />
          </PropertyRow>
        )}
      />
      {projectId && (
        <Form.Field
          control={control}
          name="milestoneId"
          render={({ field }) => (
            <PropertyRow label={t('milestone', 'Milestone')}>
              <MilestonePicker
                variant="ghost"
                projectId={projectId}
                value={field.value}
                onChange={field.onChange}
              />
            </PropertyRow>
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
          <PropertyRow label={t('start-date', 'Start date')}>
            <DateField
              aria-label={t('start-date', 'Start date')}
              variant="field"
              value={isoDayOf(field.value)}
              onSave={(day) => field.onChange(fromIsoDay(day))}
              placeholder={t('none', 'None')}
            >
              <IconCalendar aria-hidden />
            </DateField>
          </PropertyRow>
        )}
      />
      <Form.Field
        control={control}
        name="targetDate"
        render={({ field }) => (
          <PropertyRow label={t('target-date', 'Target date')}>
            <DateField
              aria-label={t('target-date', 'Target date')}
              variant="field"
              value={isoDayOf(field.value)}
              onSave={(day) => field.onChange(fromIsoDay(day))}
              placeholder={t('none', 'None')}
            >
              <IconCalendar aria-hidden />
            </DateField>
          </PropertyRow>
        )}
      />
    </>
  );
};

/** Every default a template sets, as the task's own property rows. */
export const TemplateDefaultsSection = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');

  return (
    <Form.Section
      title={t('task-defaults', 'Task defaults')}
      description={t('template-hint', 'New tasks from this template start with what you set here.')}
    >
      <div className="flex flex-col gap-1.5">
        <WorkRows team={team} />
        <PlaceRows team={team} />
        <DateRows />
      </div>
    </Form.Section>
  );
};
