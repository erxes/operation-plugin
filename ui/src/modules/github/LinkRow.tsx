import { IconGitBranch, IconLinkOff } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Avatar, Badge, Button, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { GitHubLink } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { lookOf, TONE_TEXT } from './github.ts';

const REVIEWS: Record<string, { variant: 'success' | 'warning'; label: [string, string] }> = {
  approved: { variant: 'success', label: ['github-approved', 'Approved'] },
  changes_requested: {
    variant: 'warning',
    label: ['github-changes-requested', 'Changes requested'],
  },
};

/** An issue or pull request on a task: GitHub's state icon, its title, and where it stands. */
export const LinkRow = ({ link, canUnlink }: { link: GitHubLink; canUnlink: boolean }) => {
  const { t } = useTranslation('operation');
  const look = lookOf(link);
  const review = link.review ? REVIEWS[link.review] : undefined;
  const StateIcon = look.icon;

  const unlink = useMutation(
    orpc.github.unlink.mutationOptions(useMutationHandlers([orpc.github.key()])),
  );

  const state = t(look.label[0], look.label[1]);

  return (
    <li className="group flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-accent">
      <StateIcon className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT[look.tone])} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <a
          href={link.url}
          target="_blank"
          rel="noreferrer"
          className="truncate text-sm font-medium hover:underline"
        >
          {link.title}
        </a>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className={TONE_TEXT[look.tone]}>{state}</span>
          <span className="truncate">
            {link.repoFullName}#{link.number}
          </span>
          {link.kind === 'pull' && link.branch && (
            <span className="inline-flex min-w-0 items-center gap-1 font-mono">
              <IconGitBranch className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{link.branch}</span>
            </span>
          )}
          {review && (
            <Badge size="sm" variant={review.variant}>
              {t(review.label[0], review.label[1])}
            </Badge>
          )}
          {link.kind === 'pull' && link.state === 'open' && !link.closes && (
            <span>{t('github-mentions', 'Mentions this task')}</span>
          )}
        </div>
      </div>
      {link.authorLogin && (
        <Avatar size="xs" className="mt-0.5 shrink-0" title={link.authorLogin}>
          {link.authorAvatarUrl && <Avatar.Image src={link.authorAvatarUrl} alt="" />}
          <Avatar.Fallback>{link.authorLogin.slice(0, 1).toUpperCase()}</Avatar.Fallback>
        </Avatar>
      )}
      {canUnlink && (
        <Button
          variant="ghost"
          size="icon"
          className="size-6 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          aria-label={t('github-unlink', 'Unlink {{name}}', {
            name: `${link.repoFullName}#${link.number}`,
          })}
          disabled={unlink.isPending}
          onClick={() => unlink.mutate({ id: link.id })}
        >
          <IconLinkOff className="size-3.5" />
        </Button>
      )}
    </li>
  );
};
