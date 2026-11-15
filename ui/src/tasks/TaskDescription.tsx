import { useMutation } from '@tanstack/react-query';
import { Editor } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Task } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

export const TaskDescription = ({ task, disabled }: { task: Task; disabled: boolean }) => {
  const { t } = useTranslation('operation');
  const [revision, setRevision] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<string | null>(null);
  const [initial, setInitial] = useState(task.description ?? '');
  const saved = useRef(task.description ?? '');

  const update = useMutation(
    orpc.tasks.update.mutationOptions(
      useMutationHandlers([orpc.tasks.key(), orpc.activities.key()]),
    ),
  );

  const { mutate } = update;
  useEffect(
    () => () => {
      clearTimeout(timer.current);

      if (pending.current !== null) mutate({ id: task.id, description: pending.current });
    },
    [mutate, task.id],
  );

  const change = (description: string) => {
    if (disabled) return;
    clearTimeout(timer.current);

    if (description === saved.current) {
      pending.current = null;
      setWaiting(false);

      return;
    }

    pending.current = description;
    setWaiting(true);
    timer.current = setTimeout(() => {
      pending.current = null;
      setWaiting(false);
      mutate(
        { id: task.id, description },
        {
          onSuccess: () => {
            saved.current = description;
          },
        },
      );
    }, 800);
  };

  return (
    <div
      className="text-sm"
      onKeyDownCapture={(event) => {
        if (event.key !== 'Escape') return;
        clearTimeout(timer.current);
        pending.current = null;
        setWaiting(false);
        setInitial(saved.current);
        setRevision((value) => value + 1);
      }}
    >
      <Editor
        key={`${task.id}-${revision}`}
        initialContent={initial || undefined}
        label={t('description', 'Description')}
        onChange={change}
        readonly={disabled}
        scope={`operation-task-${task.id}`}
        variant="default"
        className="h-auto min-h-28"
      />
      <output className="block h-5 text-xs text-muted-foreground" aria-live="polite">
        {waiting || update.isPending
          ? t('saving', 'Saving…')
          : update.isError
            ? t('save-failed', 'Could not save')
            : update.isSuccess
              ? t('saved', 'Saved')
              : ''}
      </output>
    </div>
  );
};
