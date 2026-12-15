import { IconBrandDiscord } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useLive } from '~/lib/live.ts';
import { orpc } from '~/orpc.ts';

/**
 * "Reported in Discord by …" on a task or triage request reported with `/triage new`, by the
 * reporter's display name or @username. Nothing for one made in erxes.
 */
export const DiscordReporter = ({ recordId }: { recordId: string }) => {
  const { t } = useTranslation('operation');
  const input = { recordId };
  const report = useQuery(orpc.discord.report.queryOptions({ input }));

  useLive(['discord'], [orpc.discord.report.key({ input })]);

  if (!report.data) return null;

  const { username, displayName } = report.data;

  return (
    <p
      className="flex items-center gap-2 px-2 text-sm text-muted-foreground"
      title={`@${username}`}
    >
      <IconBrandDiscord className="size-4 shrink-0 text-foreground" aria-hidden />
      {t('discord-reported-by', 'Reported in Discord by {{name}}', {
        name: displayName || `@${username}`,
      })}
    </p>
  );
};
