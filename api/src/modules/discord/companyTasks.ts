import { count, eq, notInArray, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { STATUS_TYPES, statuses, tasks, teams, triages } from '#/db/schema.ts';
import { teamKey } from '#/modules/teams/service.ts';
import type { ANSWER } from './interaction.ts';
import { EPHEMERAL } from './interaction.ts';
import { cut, escapeMarkdown } from './text.ts';

// `/tasks` in a customer channel: the company's triage requests and tasks, last updated first, ten
// a page. Only the person who ran it sees the list, and it never shows descriptions or assignees.
// Its buttons carry the filter and page, so a click asks for the page again.

const PAGE_SIZE = 10;

const PREFIX = 'operation:tasks';

const Filter = z.enum(['open', 'all']);

type Filter = z.infer<typeof Filter>;

/** A button's custom id: what it does, the filter and the page it opens. */
const ButtonId = z
  .string()
  .regex(/^operation:tasks:(?:filter|previous|next):(?:open|all):\d{1,4}$/)
  .transform((id) => {
    const [, , , filter, page] = id.split(':');

    return { filter: Filter.parse(filter), page: Number(page) };
  });

/** The page a `/tasks` button asks for, or null when it is not one of them. */
export const tasksButton = (customId: string | undefined) =>
  ButtonId.safeParse(customId).data ?? null;

const buttonId = (action: 'filter' | 'previous' | 'next', filter: Filter, page: number) =>
  `${PREFIX}:${action}:${filter}:${page}`;

const CLOSED = [STATUS_TYPES.completed, STATUS_TYPES.cancelled];

type Conditions = { triage: SQL; task: SQL };

/** The company's requests and tasks under the filter: each side's query conditions. */
const conditionsOf = (companyId: string, filter: Filter): Conditions => {
  const triage = eq(triages.companyId, companyId);
  const task = eq(tasks.companyId, companyId);

  if (filter === 'all') return { triage, task };

  return {
    triage: sql`${triage} and ${eq(triages.status, STATUS_TYPES.triage)}`,
    task: sql`${task} and ${notInArray(tasks.statusType, CLOSED)}`,
  };
};

const Row = z.object({
  kind: z.enum(['triage', 'task']),
  number: z.coerce.number(),
  name: z.string(),
  team_name: z.string(),
  status_name: z.string().nullable(),
  declined: z.boolean(),
  open: z.boolean(),
  target_date: z.coerce.date().nullable(),
});

type Row = z.infer<typeof Row>;

const pageOf = async (tx: Tx, where: Conditions, page: number) => {
  const { rows } = await tx.execute(sql`
    select 'triage' as kind, ${triages.number} as number, ${triages.name} as name,
      ${teams.name} as team_name, null as status_name,
      ${triages.status} = ${STATUS_TYPES.cancelled} as declined, false as open,
      null::timestamptz as target_date, ${triages.updatedAt} as updated_at, ${triages.id} as id
    from ${triages} join ${teams} on ${teams.id} = ${triages.teamId}
    where ${where.triage}
    union all
    select 'task', ${tasks.number}, ${tasks.name}, ${teams.name}, ${statuses.name}, false,
      ${tasks.statusType} not in (${STATUS_TYPES.completed}, ${STATUS_TYPES.cancelled}),
      ${tasks.targetDate}, ${tasks.updatedAt}, ${tasks.id}
    from ${tasks} join ${teams} on ${teams.id} = ${tasks.teamId}
      left join ${statuses} on ${statuses.id} = ${tasks.statusId}
    where ${where.task}
    order by updated_at desc, id desc
    limit ${PAGE_SIZE} offset ${page * PAGE_SIZE}
  `);

  return rows.map((row) => Row.parse(row));
};

const totalOf = async (tx: Tx, where: Conditions) => {
  const [[requests], [records]] = await Promise.all([
    tx.select({ n: count() }).from(triages).where(where.triage),
    tx.select({ n: count() }).from(tasks).where(where.task),
  ]);

  return (requests?.n ?? 0) + (records?.n ?? 0);
};

const line = (row: Row) => {
  const label =
    row.kind === 'task' ? `${teamKey(row.team_name)}-${row.number}` : `Request #${row.number}`;

  const status =
    row.kind === 'task'
      ? (row.status_name ?? 'No status')
      : row.declined
        ? 'Declined'
        : 'Waiting for review';

  const due =
    row.open && row.target_date
      ? ` · due <t:${Math.floor(row.target_date.getTime() / 1000)}:R>`
      : '';

  return `\`${label}\` ${escapeMarkdown(cut(row.name, 80))} — ${escapeMarkdown(status)}${due}`;
};

const button = (label: string, customId: string, disabled: boolean) => ({
  type: 2,
  style: 2,
  label,
  custom_id: customId,
  disabled,
});

/**
 * The page as Discord's message: `type` is a new private message for the command, or an update of
 * the list for a button.
 */
export const companyTasks = async (
  tx: Tx,
  channel: { companyId: string; channelName: string },
  view: { filter: Filter; page: number; type: typeof ANSWER.message | typeof ANSWER.updateMessage },
) => {
  const where = conditionsOf(channel.companyId, view.filter);
  const total = await totalOf(tx, where);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(view.page, pages - 1);
  const rows = await pageOf(tx, where, page);
  const open = view.filter === 'open';

  return {
    type: view.type,
    data: {
      flags: EPHEMERAL,
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: cut(`#${channel.channelName} · ${open ? 'Open' : 'All'} tasks (${total})`, 256),
          description:
            rows.length > 0
              ? rows.map(line).join('\n')
              : open
                ? 'No open tasks right now.'
                : 'No tasks yet.',
          color: 0x3b_82_f6,
          footer: { text: `Page ${page + 1} of ${pages}` },
        },
      ],
      components: [
        {
          type: 1,
          components: [
            button('Open', buttonId('filter', 'open', 0), open),
            button('All', buttonId('filter', 'all', 0), !open),
            button(
              'Previous',
              buttonId('previous', view.filter, Math.max(page - 1, 0)),
              page === 0,
            ),
            button('Next', buttonId('next', view.filter, page + 1), page >= pages - 1),
          ],
        },
      ],
    },
  };
};
