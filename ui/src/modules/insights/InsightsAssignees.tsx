import { Table, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { useMembers } from '~/lib/members.ts';
import type { Insights } from '~/lib/types.ts';

/** Each assignee's completed tasks and scope in the period, their lead time and open tasks now. */
export const InsightsAssignees = ({ rows }: { rows: Insights['assignees'] }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const members = useMembers(rows.map((row) => row.assigneeId));

  return (
    <Table aria-label={t('by-assignee', 'By assignee')}>
      <Table.Header>
        <Table.Row>
          <Table.Head className="w-full">{t('assignee', 'Assignee')}</Table.Head>
          <Table.Head className="w-28 text-right">{t('completed', 'Completed')}</Table.Head>
          <Table.Head className="w-28 text-right">{t('points-completed', 'Points')}</Table.Head>
          <Table.Head className="w-28 text-right">{t('lead-time', 'Lead time')}</Table.Head>
          <Table.Head className="w-28 text-right">{t('open-now', 'Open now')}</Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {rows.map((row) => (
          <Table.Row key={row.assigneeId ?? 'none'}>
            <Table.Cell inset="x">
              <MemberLabel
                id={row.assigneeId}
                member={row.assigneeId ? members.get(row.assigneeId) : undefined}
              />
            </Table.Cell>
            <Table.Cell inset="x" numeric>
              {format.number(row.completed)}
            </Table.Cell>
            <Table.Cell inset="x" numeric>
              {format.number(row.completedScope)}
            </Table.Cell>
            <Table.Cell inset="x" numeric>
              {row.leadDays === null
                ? '—'
                : t('days-count', '{{count}} d', { count: row.leadDays })}
            </Table.Cell>
            <Table.Cell inset="x" numeric>
              {format.number(row.open)}
            </Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table>
  );
};
