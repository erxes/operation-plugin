import { IconCopy, IconPlayerPause, IconPlayerPlay, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Alert, Badge, Button, Input, Label, Sheet, toast, useConfirm } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClipboard } from '~/lib/clipboard.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { DiscordConnection } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { DEVELOPER_PORTAL_URL } from './discord.ts';
import { SheetActions } from './SheetActions.tsx';

/** On, Paused or Off: whether members can link their accounts through this server. */
export const LinkingBadge = ({ connection }: { connection: DiscordConnection }) => {
  const { t } = useTranslation('operation');

  if (!connection.hasClientSecret) {
    return <Badge variant="secondary">{t('discord-linking-off-short', 'Off')}</Badge>;
  }

  return connection.memberLinkingPaused ? (
    <Badge variant="warning">{t('discord-linking-paused', 'Paused')}</Badge>
  ) : (
    <Badge variant="success">{t('discord-linking-on', 'On')}</Badge>
  );
};

/** The address Discord sends members back to, to add under OAuth2 › Redirects. */
const RedirectUri = ({ uri }: { uri: string }) => {
  const { t } = useTranslation('operation');
  const copy = useClipboard();
  const id = useId();

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{t('discord-redirect-uri', 'Redirect URI')}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} readOnly value={uri} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t('discord-copy-redirect-uri', 'Copy the redirect URI')}
          onClick={() => void copy(uri)}
        >
          <IconCopy />
        </Button>
      </div>
    </div>
  );
};

/** Pause or resume linking and keep the secret, or clear the secret. */
const LinkingControls = ({ connection }: { connection: DiscordConnection }) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const handlers = useMutationHandlers([orpc.discord.key()]);
  const setLinking = useMutation(orpc.discord.setMemberLinking.mutationOptions(handlers));
  const clear = useMutation(orpc.discord.clearClientSecret.mutationOptions(handlers));
  const paused = connection.memberLinkingPaused;

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={setLinking.isPending}
        onClick={() => setLinking.mutate({ connectionId: connection.id, enabled: paused })}
      >
        {paused ? <IconPlayerPlay /> : <IconPlayerPause />}
        {paused ? t('discord-resume-linking', 'Resume') : t('discord-pause-linking', 'Pause')}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={clear.isPending}
        onClick={() =>
          void confirm({
            message: t(
              'discord-clear-secret-confirm',
              'Remove the client secret? Members can no longer link accounts through {{name}}. Accounts already linked stay linked.',
              { name: connection.guildName },
            ),
          }).then(() => clear.mutate({ connectionId: connection.id }))
        }
      >
        <IconTrash />
        {t('discord-clear-secret', 'Clear')}
      </Button>
    </div>
  );
};

const LinkingHeader = ({ connection }: { connection: DiscordConnection }) => {
  const { t } = useTranslation('operation');

  return (
    <Sheet.Header>
      <Sheet.Title>
        {t('discord-member-linking-of', 'Member linking for {{name}}', {
          name: connection.guildName,
        })}
      </Sheet.Title>
      <Sheet.Description className="sr-only">
        {t(
          'discord-member-linking-hint',
          "Members link their Discord accounts with the application's client secret, so cards mention them.",
        )}
      </Sheet.Description>
      <Sheet.Close />
    </Sheet.Header>
  );
};

/** Where to find the secret, the redirect to add beside it, and the secret itself. */
const SecretField = ({
  connection,
  secret,
  onChange,
}: {
  connection: DiscordConnection;
  secret: string;
  onChange: (secret: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const secretId = useId();

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t(
          'discord-member-linking-steps',
          'In the Discord Developer Portal, open the application, then OAuth2. Add this redirect, reset the client secret, and paste it here.',
        )}{' '}
        <a
          href={DEVELOPER_PORTAL_URL}
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          {t('discord-developer-portal', 'Discord Developer Portal')}
        </a>
      </p>
      <RedirectUri uri={connection.oauthRedirectUri} />
      <div className="flex flex-col gap-2">
        <Label htmlFor={secretId}>{t('discord-client-secret', 'Client secret')}</Label>
        <Input
          id={secretId}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={
            connection.hasClientSecret
              ? t(
                  'discord-replace-secret-placeholder',
                  'Paste a new secret to replace the saved one',
                )
              : t('discord-paste-secret', 'Paste the client secret')
          }
          value={secret}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </>
  );
};

const LinkingForm = ({
  connection,
  close,
}: {
  connection: DiscordConnection;
  close: () => void;
}) => {
  const { t } = useTranslation('operation');
  const [secret, setSecret] = useState('');

  const save = useMutation(
    orpc.discord.setClientSecret.mutationOptions({
      ...useMutationHandlers([orpc.discord.key()]),
      onSuccess: () => {
        toast({
          variant: 'success',
          title: t('discord-secret-saved', 'Member linking is on for {{name}}', {
            name: connection.guildName,
          }),
        });
        close();
      },
    }),
  );

  return (
    <form
      className="flex h-full min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();

        if (secret.trim())
          save.mutate({ connectionId: connection.id, clientSecret: secret.trim() });
      }}
    >
      <LinkingHeader connection={connection} />
      <Sheet.Content>
        <div className="flex flex-col gap-4">
          <SecretField connection={connection} secret={secret} onChange={setSecret} />
          {save.error && (
            <Alert variant="destructive">
              <Alert.Title>{t('discord-secret-refused', 'The secret was not saved')}</Alert.Title>
              <Alert.Description>{save.error.message}</Alert.Description>
            </Alert>
          )}
          {connection.hasClientSecret && (
            <div className="flex flex-col gap-2">
              <span className="flex items-center gap-2 text-sm font-medium">
                {t('discord-member-linking', 'Member linking')}
                <LinkingBadge connection={connection} />
              </span>
              <LinkingControls connection={connection} />
            </div>
          )}
        </div>
      </Sheet.Content>
      <SheetActions
        label={
          connection.hasClientSecret
            ? t('discord-replace-secret', 'Replace secret')
            : t('discord-save-secret', 'Save secret')
        }
        busy={save.isPending}
        disabled={!secret.trim()}
        close={close}
      />
    </form>
  );
};

/** Sets up member linking on a server: the redirect to add in Discord, and the client secret. */
export const MemberLinkingSheet = ({
  connection,
  onOpenChange,
}: {
  connection: DiscordConnection | null;
  onOpenChange: (open: boolean) => void;
}) => (
  <Sheet open={connection !== null} onOpenChange={onOpenChange}>
    <Sheet.View size="lg">
      {connection && <LinkingForm connection={connection} close={() => onOpenChange(false)} />}
    </Sheet.View>
  </Sheet>
);
