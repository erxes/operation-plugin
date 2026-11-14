import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { useTaskDraft } from './useTaskDraft.ts';

export const DraftAvailability = ({ form }: { form: ReturnType<typeof useTaskDraft> }) => {
  const { t } = useTranslation('operation');

  if (form.choicesError)
    return (
      <div className="flex items-center gap-2">
        <p role="alert" className="text-sm text-destructive">
          {t('task-options-failed', 'Task options did not load.')}
        </p>
        <Button type="button" variant="outline" onClick={form.retryChoices}>
          {t('retry', 'Try again')}
        </Button>
      </div>
    );

  if (form.teamsPending)
    return (
      <output className="text-sm text-muted-foreground">
        {t('loading-task-options', 'Loading task options…')}
      </output>
    );

  if (!form.current)
    return (
      <p className="text-sm text-muted-foreground">
        {t('join-team-first', 'Join a team in Operation settings to create tasks.')}
      </p>
    );

  return null;
};
