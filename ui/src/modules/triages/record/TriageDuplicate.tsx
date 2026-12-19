import { IconCopy } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { PanelFormRow, toast } from 'erxes-ui';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { Picker } from '~/components/Picker.tsx';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Triage } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { ReviewForm } from './ReviewForm.tsx';

/** Tasks by name, any team's, for the request to repeat. */
const useTaskOptions = (search: string) => {
  const found = useQuery({
    ...orpc.tasks.list.queryOptions({ input: { search: search || undefined, limit: 30 } }),
    placeholderData: keepPreviousData,
  });

  return (found.data?.items ?? []).map((task) => ({
    value: task.id,
    label: task.name,
    icon: <StatusIcon type={task.statusType} />,
  }));
};

/**
 * Mark as duplicate: the request is declined as a repeat of a task; its requester follows the
 * task from then on and hears why.
 */
export const DuplicateForm = ({ triage, onDone }: { triage: Triage; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useState('');
  const options = useTaskOptions(useDeferredValue(search));
  const [taskId, setTaskId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const mark = useMutation(
    orpc.triages.markDuplicate.mutationOptions(
      useMutationHandlers([orpc.triages.key()], () => {
        toast({ title: t('request-duplicate', 'Marked as a duplicate') });
        onDone();
      }),
    ),
  );

  return (
    <ReviewForm
      title={t('mark-duplicate', 'Mark as duplicate')}
      saveLabel={t('mark-duplicate', 'Mark as duplicate')}
      saving={mark.isPending}
      onCancel={onDone}
      onSubmit={() => {
        setSubmitted(true);

        if (taskId) mark.mutate({ id: triage.id, taskId });
      }}
    >
      <PanelFormRow
        label={t('duplicate-of', 'Duplicate of')}
        icon={IconCopy}
        required
        hint={t('duplicate-hint', 'Its requester follows this task and hears when it changes')}
        error={submitted && !taskId ? t('task-needed', 'Pick a task') : undefined}
      >
        <Picker
          variant="outline"
          className="w-full"
          label={t('duplicate-of', 'Duplicate of')}
          placeholder={t('search-tasks', 'Search tasks')}
          value={taskId}
          options={options}
          onSearch={setSearch}
          onChange={setTaskId}
        />
      </PanelFormRow>
    </ReviewForm>
  );
};
