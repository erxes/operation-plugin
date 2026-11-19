import {
  IconCircleCheck,
  IconCircleDot,
  IconCircleOff,
  IconGitMerge,
  IconGitPullRequest,
  IconGitPullRequestClosed,
  IconGitPullRequestDraft,
} from '@tabler/icons-react';
import type { GitHubLink } from '~/lib/types.ts';

/**
 * The branch name GitHub would show for the task, `eng-12-faster-sign-in`. Operation reads the
 * key back from a pull request's branch, so the task links itself.
 */
export const branchName = (teamKey: string, number: number, name: string) => {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replaceAll(/^-+|-+$/g, '');

  return [teamKey.toLowerCase(), number, slug].filter(Boolean).join('-');
};

type Tone = 'success' | 'info' | 'muted' | 'destructive';

/** How a link looks: GitHub's own icon for its state, its tone, and the word for it. */
export const lookOf = (link: Pick<GitHubLink, 'kind' | 'state' | 'stateReason' | 'draft'>) => {
  if (link.kind === 'issue') {
    if (link.state === 'open') {
      return { icon: IconCircleDot, tone: 'success', label: ['github-open', 'Open'] } as const;
    }

    return link.stateReason === 'not_planned'
      ? ({
          icon: IconCircleOff,
          tone: 'muted',
          label: ['github-not-planned', 'Not planned'],
        } as const)
      : ({ icon: IconCircleCheck, tone: 'info', label: ['github-closed', 'Closed'] } as const);
  }

  if (link.state === 'merged') {
    return { icon: IconGitMerge, tone: 'info', label: ['github-merged', 'Merged'] } as const;
  }

  if (link.state === 'closed') {
    return {
      icon: IconGitPullRequestClosed,
      tone: 'destructive',
      label: ['github-closed', 'Closed'],
    } as const;
  }

  return link.draft
    ? ({ icon: IconGitPullRequestDraft, tone: 'muted', label: ['github-draft', 'Draft'] } as const)
    : ({ icon: IconGitPullRequest, tone: 'success', label: ['github-open', 'Open'] } as const);
};

/** The icon's colour for each tone, written out so Tailwind finds the classes. */
export const TONE_TEXT: Record<Tone, string> = {
  success: 'text-success-text',
  info: 'text-info-text',
  muted: 'text-muted-foreground',
  destructive: 'text-destructive-text',
};

/** GitHub's web address the app lives on: github.com, or a GitHub Enterprise host. */
export const githubWeb = (appUrl: string) => new URL(appUrl).origin;

/**
 * Sends the browser to GitHub with the app's manifest: GitHub takes it only as a form post, and
 * asks the member to name and create the app there.
 */
export const postManifest = (url: string, manifest: string) => {
  const form = document.createElement('form');
  const field = document.createElement('input');

  form.method = 'post';
  form.action = url;
  field.type = 'hidden';
  field.name = 'manifest';
  field.value = manifest;
  form.append(field);
  document.body.append(form);
  form.submit();
};
