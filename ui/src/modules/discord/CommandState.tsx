import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Badge, Button, Spinner, toast, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { DiscordConnection } from '~/lib/types.ts';
import { orpc, statusOf } from '~/orpc.ts';

/** The API's answer when something else gets the bot's interactions: its endpoint or commands. */
const TAKEN = 409;

type State = 'on' | 'off' | 'failed';

const stateOf = (connection: DiscordConnection): State => {
  if (connection.commandsError) return 'failed';

  return connection.commandsRegisteredAt ? 'on' : 'off';
};

const done = (title: string) => () => toast({ title });

/** The enable and disable calls, refetching the servers either way and toasting a failure. */
const useCommandCalls = (connection: DiscordConnection) => {
  const { t } = useTranslation('operation');
  const queryClient = useQueryClient();
  const refetch = () => queryClient.invalidateQueries({ queryKey: orpc.discord.key() });

  const failed = (error: Error) =>
    toast({
      variant: 'destructive',
      title: t('discord-commands-failed', 'Slash commands did not change'),
      description: error.message,
    });

  const enable = useMutation(
    orpc.discord.enableCommands.mutationOptions({
      onSettled: refetch,
      onSuccess: done(
        t('discord-commands-on-in', 'Slash commands are on in {{name}}', {
          name: connection.guildName,
        }),
      ),
    }),
  );

  const disable = useMutation(
    orpc.discord.disableCommands.mutationOptions({
      onSettled: refetch,
      onSuccess: done(
        t('discord-commands-off-in', 'Slash commands are off in {{name}}', {
          name: connection.guildName,
        }),
      ),
      onError: failed,
    }),
  );

  return { enable, disable, failed };
};

/**
 * Turns slash commands on or off, asking first. When the API refuses because something else gets
 * the bot's interactions, shows why and offers a take-over behind a second confirm.
 */
const useCommandActions = (connection: DiscordConnection) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const { enable, disable, failed } = useCommandCalls(connection);
  const name = { name: connection.guildName };
  const connectionId = connection.id;

  const takeOver = async (refusal: Error) => {
    await confirm({
      message: refusal.message,
      options: {
        description: t(
          'discord-take-over-hint',
          'Taking it over sends all of this bot’s interactions to erxes. What is named above stops working until the bot is pointed back.',
        ),
        okLabel: t('discord-take-over', 'Take over anyway'),
        variants: { ok: 'destructive' },
      },
    });

    await enable.mutateAsync({ connectionId, takeOver: true }).catch(failed);
  };

  const turnOn = async () => {
    await confirm({
      message: t('discord-turn-on-confirm', 'Turn on slash commands in {{name}}?', name),
      options: {
        description: t(
          'discord-turn-on-hint',
          'erxes receives this bot’s interactions and adds /triage and /tasks to the server, so customers can report issues and see their tasks.',
        ),
        okLabel: t('discord-turn-on', 'Turn on'),
      },
    });

    try {
      await enable.mutateAsync({ connectionId });
    } catch (error) {
      if (!(error instanceof Error)) throw error;

      if (statusOf(error) !== TAKEN) {
        failed(error);

        return;
      }

      await takeOver(error);
    }
  };

  const turnOff = async () => {
    await confirm({
      message: t('discord-turn-off-confirm', 'Turn off slash commands in {{name}}?', name),
      options: {
        description: t(
          'discord-turn-off-hint',
          '/triage and /tasks are removed from the server. The bot’s other commands stay.',
        ),
        okLabel: t('discord-turn-off', 'Turn off'),
      },
    });

    disable.mutate({ connectionId });
  };

  return { turnOn, turnOff, busy: enable.isPending || disable.isPending };
};

/**
 * What changing a server's slash commands does now: Turn off when they are on, Turn on when they
 * are off, Try again after a failure. Disabled while a change runs or the bot is broken.
 */
export const useCommandAction = (connection: DiscordConnection) => {
  const { t } = useTranslation('operation');
  const { turnOn, turnOff, busy } = useCommandActions(connection);
  const state = stateOf(connection);

  const label = {
    on: t('discord-turn-off', 'Turn off'),
    off: t('discord-turn-on', 'Turn on'),
    failed: t('retry', 'Try again'),
  }[state];

  return {
    state,
    label,
    busy,
    disabled: busy || connection.status !== 'active',
    run: state === 'on' ? turnOff : turnOn,
  };
};

/** A server's slash commands: On, Off or Failed. */
export const CommandBadge = ({ connection }: { connection: DiscordConnection }) => {
  const { t } = useTranslation('operation');

  return {
    on: <Badge variant="success">{t('discord-commands-on', 'On')}</Badge>,
    off: <Badge variant="secondary">{t('discord-commands-off', 'Off')}</Badge>,
    failed: <Badge variant="destructive">{t('discord-commands-failed-badge', 'Failed')}</Badge>,
  }[stateOf(connection)];
};

/** The alert's button: tries turning slash commands on again. */
const TryAgainButton = ({ connection }: { connection: DiscordConnection }) => {
  const action = useCommandAction(connection);

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={action.disabled}
      aria-label={`${action.label}: ${connection.guildName}`}
      onClick={() => void action.run()}
    >
      {action.busy && <Spinner size="sm" />}
      {action.label}
    </Button>
  );
};

/** Why a server's slash commands failed, in full, with Try again. Nothing when they didn't. */
export const CommandsFailedAlert = ({ connection }: { connection: DiscordConnection }) => {
  const { t } = useTranslation('operation');

  if (!connection.commandsError) return null;

  return (
    <Alert variant="destructive">
      <Alert.Title>
        {t('discord-commands-failed-in', 'Slash commands failed in {{name}}', {
          name: connection.guildName,
        })}
      </Alert.Title>
      <Alert.Description>
        <span>{connection.commandsError}</span>
        <TryAgainButton connection={connection} />
      </Alert.Description>
    </Alert>
  );
};
