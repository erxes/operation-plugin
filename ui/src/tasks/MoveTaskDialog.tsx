import { Button, Dialog } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Picker } from '../components/Picker.tsx';
import type { Task } from '../lib/types.ts';
import { useTaskMove } from './useTaskMove.ts';

export const MoveTaskDialog = ({
  task,
  open,
  onOpenChange,
}: {
  task: Task;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const [teamId, setTeamId] = useState<string | null>(null);
  const { teams, moveTo, pending, error } = useTaskMove(task, onOpenChange);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content>
        <Dialog.Header>
          <Dialog.Title>{t('move-to-team', 'Move to team')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'move-team-hint',
              'Uses the destination team’s matching status and leaves the current cycle. Keeps the project and milestone when the project includes that team.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <Picker
          label={t('team', 'Team')}
          value={teamId}
          onChange={setTeamId}
          options={(teams.data ?? [])
            .filter((team) => team.id !== task.teamId)
            .map((team) => ({ value: team.id, label: team.name }))}
        />
        {error && <p role="alert">{t('move-options-failed', 'Move options did not load')}</p>}
        <Dialog.Footer>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('cancel', 'Cancel')}
          </Button>
          <Button
            disabled={!teamId || pending || Boolean(error)}
            onClick={() => teamId && moveTo(teamId)}
          >
            {t('move-task', 'Move task')}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};
