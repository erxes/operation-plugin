import { z } from 'zod';
import { Snowflake } from './client.ts';

// What Discord sends to the interactions endpoint, as Operation reads it, and the answers it
// takes back. Discord waits three seconds for an answer.

/** Interaction types Operation answers. */
export const INTERACTION = { ping: 1, command: 2, component: 3, modalSubmit: 5 } as const;

/** Answer types. */
export const ANSWER = { pong: 1, message: 4, updateMessage: 7, modal: 9 } as const;

/** Only the person who ran the command sees the answer. */
export const EPHEMERAL = 1 << 6;

const User = z.object({
  id: Snowflake,
  username: z.string(),
  global_name: z.string().nullish(),
});

/** A modal's component as it comes back: a label wraps one input, a row holds several. */
type ModalComponent = {
  type: number;
  custom_id?: string;
  value?: string;
  values?: string[];
  component?: ModalComponent;
  components?: ModalComponent[];
};

const ModalComponent: z.ZodType<ModalComponent> = z.lazy(() =>
  z.object({
    type: z.number(),
    custom_id: z.string().optional(),
    value: z.string().optional(),
    values: z.array(z.string()).optional(),
    component: ModalComponent.optional(),
    components: z.array(ModalComponent).optional(),
  }),
);

export const Interaction = z.object({
  id: Snowflake,
  application_id: Snowflake,
  type: z.number().int(),
  token: z.string().min(1).max(1000),
  guild_id: Snowflake.optional(),
  channel_id: Snowflake.optional(),
  /** A thread names the channel it is under. */
  channel: z.object({ id: Snowflake, parent_id: Snowflake.nullish() }).optional(),
  /** In a server, the user comes as a member; in a DM, as a user. */
  member: z.object({ user: User }).optional(),
  user: User.optional(),
  data: z
    .object({
      name: z.string().optional(),
      custom_id: z.string().optional(),
      options: z.array(z.object({ type: z.number(), name: z.string() })).optional(),
      components: z.array(ModalComponent).optional(),
    })
    .optional(),
});

export type Interaction = z.infer<typeof Interaction>;

export type DiscordReporter = z.infer<typeof User>;

export const userOf = (interaction: Interaction) => interaction.member?.user ?? interaction.user;

/** A modal field's value, wherever Discord nested it. */
export const modalValue = (components: ModalComponent[] | undefined, customId: string): string => {
  for (const component of components ?? []) {
    if (component.custom_id === customId) return component.value ?? component.values?.[0] ?? '';

    const nested = modalValue(
      [...(component.component ? [component.component] : []), ...(component.components ?? [])],
      customId,
    );

    if (nested) return nested;
  }

  return '';
};

/** A JSON answer Discord reads. */
export const answer = (json: unknown) => ({ status: 200, json });

/** A message only the person who acted sees; it never pings anyone. */
export const privately = (content: string) =>
  answer({
    type: ANSWER.message,
    data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } },
  });
