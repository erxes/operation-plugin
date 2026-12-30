import { PanelDescriptionField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Task } from '~/lib/types.ts';
import { useTaskSave } from './taskRecord.ts';

/** The task's description, saved when you leave it; about four lines of it in the panel. */
export const TaskDescription = ({ task, disabled }: { task: Task; disabled: boolean }) => {
  const { t } = useTranslation('operation');
  const { save } = useTaskSave(task.id);

  return (
    <PanelDescriptionField
      label={t('description', 'Description')}
      value={task.description ?? ''}
      scope={`operation-task.${task.id}.description`}
      readonly={disabled}
      onSave={(description) => save({ description })}
    />
  );
};
