import { PanelDescriptionField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { FoldedDescription } from '~/components/FoldedDescription.tsx';
import type { Task } from '~/lib/types.ts';
import { useTaskSave } from './taskRecord.ts';

/** The task's description, saved when you leave it; `folded` in the panel, above the fields. */
export const TaskDescription = ({
  task,
  disabled,
  folded = false,
}: {
  task: Task;
  disabled: boolean;
  folded?: boolean;
}) => {
  const { t } = useTranslation('operation');
  const Field = folded ? FoldedDescription : PanelDescriptionField;
  const { save } = useTaskSave(task.id);

  return (
    <Field
      label={t('description', 'Description')}
      value={task.description ?? ''}
      scope={`operation-task.${task.id}.description`}
      readonly={disabled}
      onSave={(description) => save({ description })}
    />
  );
};
