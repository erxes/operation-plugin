import { IconBrandDiscord, IconLinkOff, IconPlugConnectedX } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Avatar, Button, RelativeDateDisplay, Skeleton, toast, useConfirm } from 'erxes-ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { DiscordAccount } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { LINK_ERRORS } from './discord.ts';

type Link = NonNullable<DiscordAccount['link']>;

/**
 * Discord sends the member back with `discordLink` (their sign-in to confirm) or
 * `discordLinkError`. Each is handled once, then taken off the address.
 */
const useLinkReturn = () => {
  const { t } = useTranslation('operation');
  const [params, setParams] = useSearchParams();
  const token = params.get('discordLink');
  const error = params.get('discordLinkError');
  const handled = useRef<string | null>(null);
  const handlers = useMutationHandlers([orpc.discord.key()]);

  const confirm = useMutation(
    orpc.discord.confirmLink.mutationOptions({
      onSuccess: (link) => {
        handlers.onSuccess();
        toast({
          variant: 'success',
          title: t('discord-account-linked', 'Your Discord account {{name}} is linked', {
            name: link.username,
          }),
        });
      },
      onError: (failure) =>
        toast({
          variant: 'destructive',
          title: t('discord-link-confirm-failed', 'Could not link your Discord account'),
          description: failure.message,
        }),
    }),
  );

  const { mutate } = confirm;

  useEffect(() => {
    const returned = token ?? error;

    if (!returned || handled.current === returned) return;

    handled.current = returned;

    if (token) {
      mutate({ token });
    } else {
      const [key, english] = LINK_ERRORS[error ?? ''] ?? LINK_ERRORS.failed;

      toast({ variant: 'destructive', title: t(key, english) });
    }

    setParams(
      (current) => {
        const next = new URLSearchParams(current);

        next.delete('discordLink');
        next.delete('discordLinkError');

        return next;
      },
      { replace: true },
    );
  }, [token, error, mutate, setParams, t]);

  return confirm.isPending;
};

/** The linked account: avatar, names and when it was linked, with Unlink. */
const LinkedAccount = ({ link }: { link: Link }) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();

  const unlink = useMutation(
    orpc.discord.unlinkMine.mutationOptions({
      ...useMutationHandlers([orpc.discord.key()]),
      onSuccess: () => toast({ title: t('discord-account-unlinked', 'Discord account unlinked') }),
    }),
  );

  return (
    <div className="flex items-center gap-3 rounded-lg border p-4">
      <Avatar size="lg" className="shrink-0">
        {link.avatarUrl && <Avatar.Image src={link.avatarUrl} alt="" />}
        <Avatar.Fallback>
          {(link.displayName ?? link.username).slice(0, 2).toUpperCase()}
        </Avatar.Fallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{link.displayName ?? link.username}</span>
        <span className="truncate text-sm text-muted-foreground">
          @{link.username} · {t('discord-linked', 'Linked')}{' '}
          <RelativeDateDisplay.Value value={new Date(link.createdAt).toISOString()} />
        </span>
      </div>
      <Button
        variant="outline"
        disabled={unlink.isPending}
        onClick={() =>
          void confirm({
            message: t(
              'discord-unlink-mine-confirm',
              'Unlink your Discord account? Discord stops mentioning you when tasks are assigned to you.',
            ),
          }).then(() => unlink.mutate({}))
        }
      >
        <IconLinkOff />
        {t('discord-unlink', 'Unlink')}
      </Button>
    </div>
  );
};

/** No account linked yet: the button that signs in with Discord, in this window. */
const LinkAccount = ({ busy }: { busy: boolean }) => {
  const { t } = useTranslation('operation');

  const start = useMutation(
    orpc.discord.startLink.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('discord-link-start-failed', 'Could not start the Discord sign-in'),
          description: error.message,
        }),
    }),
  );

  return (
    <EmptyState
      icon={<IconBrandDiscord />}
      title={t('discord-no-account', 'No Discord account linked')}
      description={t(
        'discord-no-account-hint',
        'Link your Discord account so team channels mention you when a task is assigned to you.',
      )}
      action={
        <Button
          disabled={busy || start.isPending || start.isSuccess}
          onClick={() => start.mutate({})}
        >
          <IconBrandDiscord />
          {t('discord-link-account', 'Link Discord account')}
        </Button>
      }
    />
  );
};

/** Settings › Discord › My account: the member's own Discord account. */
export const AccountTab = () => {
  const { t } = useTranslation('operation');
  const confirming = useLinkReturn();
  const account = useQuery(orpc.discord.myAccount.queryOptions({ input: {} }));

  if (account.error) {
    return <ErrorState error={account.error} retry={() => void account.refetch()} />;
  }

  if (account.isPending) return <Skeleton className="h-20" />;

  const { link, linkingEnabled } = account.data;

  if (link) return <LinkedAccount link={link} />;

  if (!linkingEnabled) {
    return (
      <EmptyState
        icon={<IconPlugConnectedX />}
        title={t('discord-linking-off', 'Discord account linking is off')}
        description={t(
          'discord-linking-off-hint',
          "An admin turns it on in Settings › Discord › Servers with the Discord application's client secret.",
        )}
      />
    );
  }

  return <LinkAccount busy={confirming} />;
};
