import { Alert, Checkbox, cn, ToggleGroup } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiscordEvent, DiscordMention } from '~/lib/types.ts';
import { EVENT_OPTIONS, MENTION_OPTIONS } from './discord.ts';

export type EventSettings = {
  events: DiscordEvent[];
  mention: DiscordMention;
  mentionEvents: DiscordEvent[];
};

const toggled = (list: DiscordEvent[], event: DiscordEvent, on: boolean) =>
  on ? [...list, event] : list.filter((each) => each !== event);

const COLUMN = 'w-16 shrink-0 text-center text-xs font-medium text-muted-foreground';

/** Nobody, @here or @everyone, with what each one pings. */
const MentionChoice = ({
  mention,
  onChange,
}: {
  mention: DiscordMention;
  onChange: (mention: DiscordMention) => void;
}) => {
  const { t } = useTranslation('operation');
  const picked = MENTION_OPTIONS.find((option) => option.value === mention);

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{t('discord-mention', 'Mention')}</span>
      <ToggleGroup<DiscordMention>
        variant="outline"
        size="sm"
        className="self-start"
        aria-label={t('discord-mention', 'Mention')}
        value={[mention]}
        onValueChange={(next) => {
          const [value] = next;

          if (value) onChange(value);
        }}
      >
        {MENTION_OPTIONS.map((option) => (
          <ToggleGroup.Item key={option.value} value={option.value}>
            {t(option.label[0], option.label[1])}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup>
      <span className="text-xs text-muted-foreground">
        {picked && t(picked.hint[0], picked.hint[1])}{' '}
        {mention !== 'none' &&
          t('discord-mention-applies', 'It applies to the events ticked under Mention.')}
      </span>
    </div>
  );
};

type Settings = { value: EventSettings; onChange: (value: EventSettings) => void };

/** One event: what sets it off, whether the channel posts it, and whether that post mentions. */
const EventRow = ({
  option,
  id,
  value,
  onChange,
}: Settings & { option: (typeof EVENT_OPTIONS)[number]; id: string }) => {
  const { t } = useTranslation('operation');
  const { events, mention, mentionEvents } = value;
  const sent = events.includes(option.value);
  const name = t(option.label[0], option.label[1]);

  return (
    <div className="flex items-start gap-3">
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col">
        <span className="text-sm font-medium">{name}</span>
        <span className="text-xs text-muted-foreground">{t(option.hint[0], option.hint[1])}</span>
      </label>
      <span className="flex w-16 shrink-0 justify-center pt-0.5">
        <Checkbox
          id={id}
          checked={sent}
          onCheckedChange={(checked) =>
            onChange({
              ...value,
              events: toggled(events, option.value, checked),
              mentionEvents: checked
                ? mentionEvents
                : mentionEvents.filter((event) => event !== option.value),
            })
          }
        />
      </span>
      <span className="flex w-16 shrink-0 justify-center pt-0.5">
        <Checkbox
          aria-label={t('discord-mention-on', 'Mention on {{event}}', { event: name })}
          checked={sent && mentionEvents.includes(option.value)}
          disabled={mention === 'none' || !sent}
          onCheckedChange={(checked) =>
            onChange({ ...value, mentionEvents: toggled(mentionEvents, option.value, checked) })
          }
        />
      </span>
    </div>
  );
};

/** Discord shows @here and @everyone as plain text unless the bot may use them. */
const PermissionAlert = ({
  value,
  channelName,
}: {
  value: EventSettings;
  channelName: string | null;
}) => {
  const { t } = useTranslation('operation');
  const { events, mention, mentionEvents } = value;
  const label = MENTION_OPTIONS.find((option) => option.value === mention)?.label;
  const pings = mention !== 'none' && mentionEvents.some((event) => events.includes(event));

  if (!pings || !label) return null;

  return (
    <Alert variant="warning">
      <Alert.Description>
        {t(
          'discord-mention-permission',
          'The bot needs the “Mention @everyone, @here, and All Roles” permission in {{channel}}. Without it, Discord shows {{mention}} as plain text and nobody is pinged.',
          {
            channel: channelName ? `#${channelName}` : t('discord-this-channel', 'this channel'),
            mention: t(label[0], label[1]),
          },
        )}
      </Alert.Description>
    </Alert>
  );
};

/**
 * The events a channel posts, and among them the ones that mention. Unticking an event drops its
 * mention too, and with nobody to mention the Mention column is off.
 */
export const ChannelEvents = ({
  value,
  channelName,
  onChange,
}: Settings & { channelName: string | null }) => {
  const { t } = useTranslation('operation');
  const prefix = useId();

  return (
    <div className="flex flex-col gap-4">
      <MentionChoice
        mention={value.mention}
        onChange={(mention) => onChange({ ...value, mention })}
      />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 flex w-full items-end gap-3">
          <span className="flex-1 text-sm font-medium">{t('discord-events', 'Events')}</span>
          <span className={COLUMN}>{t('discord-send', 'Send')}</span>
          <span className={cn(COLUMN, value.mention === 'none' && 'opacity-50')}>
            {t('discord-mention', 'Mention')}
          </span>
        </legend>
        {EVENT_OPTIONS.map((option) => (
          <EventRow
            key={option.value}
            id={`${prefix}-${option.value}`}
            option={option}
            value={value}
            onChange={onChange}
          />
        ))}
      </fieldset>
      <PermissionAlert value={value} channelName={channelName} />
    </div>
  );
};
