import { Avatar, Badge, Button, RadioGroup, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { DiscordBotCheck } from '~/lib/types.ts';

type Guild = DiscordBotCheck['guilds'][number];

/** A Discord server's icon, falling back to its first letters as Discord does. */
export const GuildIcon = ({ name, url }: { name: string; url: string | null }) => (
  <Avatar corners="square" size="lg" className="shrink-0">
    {url && <Avatar.Image src={url} alt="" />}
    <Avatar.Fallback>{name.slice(0, 2).toUpperCase()}</Avatar.Fallback>
  </Avatar>
);

/** The bot's servers to pick one from, a page at a time. */
export const GuildList = ({
  guilds,
  value,
  onChange,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  guilds: Guild[];
  value: string | null;
  onChange: (guildId: string) => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg border p-1">
        <RadioGroup
          aria-label={t('discord-server', 'Server')}
          value={value}
          onValueChange={(next: unknown) => {
            const picked = guilds.find((guild) => guild.id === next);

            if (picked) onChange(picked.id);
          }}
        >
          {guilds.map((guild) => (
            <label
              key={guild.id}
              className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent/50"
            >
              <RadioGroup.Item value={guild.id} />
              <GuildIcon name={guild.name} url={guild.iconUrl} />
              <span className="min-w-0 flex-1 truncate font-medium">{guild.name}</span>
              {guild.connected && (
                <Badge variant="secondary">{t('discord-connected', 'Connected')}</Badge>
              )}
            </label>
          ))}
        </RadioGroup>
      </div>
      {hasMore && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore && <Spinner size="sm" />}
          {t('load-more', 'Load more')}
        </Button>
      )}
    </div>
  );
};
