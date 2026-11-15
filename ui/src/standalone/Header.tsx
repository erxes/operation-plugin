import type { Client } from '@operation/api';
import { IconExternalLink, IconLogout } from '@tabler/icons-react';
import { Avatar, Button, buttonVariants } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useMe } from '../lib/me.ts';

export type Account = NonNullable<Awaited<ReturnType<Client['account']>>>;

/**
 * What web's top bar gives Operation inside erxes: the organisation, who is
 * signed in, the way out, and a note while the plan leaves it read-only.
 */
export const Header = ({ account }: { account: Account }) => {
  const { t } = useTranslation('operation');
  const { loaded, canChange } = useMe();
  const name = account.name ?? account.email ?? '';

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-sidebar px-4">
        <span className="text-sm font-semibold">{t('operation', 'Operation')}</span>
        {account.organization && (
          <span className="truncate text-sm text-muted-foreground">{account.organization}</span>
        )}
        <a
          className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'ml-auto' })}
          href={account.erxesUrl}
        >
          <span className="hidden sm:inline">{t('open-erxes', 'Open erxes')}</span>
          <IconExternalLink />
        </a>
        <span className="flex min-w-0 items-center gap-2">
          <Avatar size="lg">
            {account.picture && <Avatar.Image src={account.picture} alt="" />}
            <Avatar.Fallback>{name.slice(0, 1).toUpperCase()}</Avatar.Fallback>
          </Avatar>
          <span className="hidden min-w-0 flex-col text-xs sm:flex">
            <span className="truncate font-medium">{name}</span>
            {account.name && account.email && (
              <span className="truncate text-muted-foreground">{account.email}</span>
            )}
          </span>
        </span>
        {/* A form post: the server checks it came from this page, ends the session and revokes it at erxes. */}
        <form method="post" action="/auth/logout">
          <Button type="submit" variant="ghost" size="sm" aria-label={t('sign-out', 'Sign out')}>
            <IconLogout />
            <span className="hidden sm:inline">{t('sign-out', 'Sign out')}</span>
          </Button>
        </form>
      </header>
      {loaded && !canChange && (
        <output className="block shrink-0 border-b bg-muted px-4 py-2 text-sm">
          {t(
            'read-only-plan',
            "Operation is read-only: it left your organisation's plan. You can read, not change.",
          )}
        </output>
      )}
    </>
  );
};
