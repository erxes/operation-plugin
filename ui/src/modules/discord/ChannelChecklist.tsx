import { skipToken, useQuery } from '@tanstack/react-query';
import { Checkbox, Skeleton } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { RowError } from '~/components/States.tsx';
import { orpc } from '~/orpc.ts';

/** Linking up to this many channels at once, as the API allows. */
export const LINK_LIMIT = 25;

/**
 * The server's text channels to check. One in `used` is disabled with its reason beside it; past
 * the limit, the unchecked ones are too.
 */
export const ChannelChecklist = ({
  connectionId,
  checked,
  used,
  onChange,
}: {
  connectionId: string | null;
  checked: string[];
  /** Why a channel can't be picked, by channel id. */
  used: Map<string, string>;
  onChange: (checked: string[]) => void;
}) => {
  const { t } = useTranslation('operation');
  const prefix = useId();

  const channels = useQuery(
    orpc.discord.channels.queryOptions({ input: connectionId ? { connectionId } : skipToken }),
  );

  if (!connectionId) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('discord-pick-server-first', 'Choose a server to see its channels.')}
      </p>
    );
  }

  if (channels.error) {
    return <RowError error={channels.error} retry={() => void channels.refetch()} />;
  }

  if (channels.isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-6" />
        ))}
      </div>
    );
  }

  if (channels.data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('discord-no-channels', 'The bot sees no text channel it can post to here.')}
      </p>
    );
  }

  const full = checked.length >= LINK_LIMIT;

  return (
    <ul className="flex flex-col gap-2">
      {channels.data.map((channel) => {
        const id = `${prefix}-${channel.id}`;
        const isChecked = checked.includes(channel.id);
        const reason = used.get(channel.id);

        return (
          <li key={channel.id} className="flex items-start gap-3">
            <Checkbox
              id={id}
              className="mt-0.5"
              checked={isChecked}
              disabled={Boolean(reason) || (full && !isChecked)}
              onCheckedChange={(next) =>
                onChange(
                  next ? [...checked, channel.id] : checked.filter((each) => each !== channel.id),
                )
              }
            />
            <label htmlFor={id} className="flex flex-col">
              <span className="text-sm font-medium">#{channel.name}</span>
              {reason && <span className="text-xs text-muted-foreground">{reason}</span>}
            </label>
          </li>
        );
      })}
    </ul>
  );
};
