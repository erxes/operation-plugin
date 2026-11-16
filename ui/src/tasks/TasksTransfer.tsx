import { useMe } from '../lib/me.ts';
import {
  dateOf,
  dayOf,
  descriptionBlocks,
  descriptionText,
  listOf,
  priorityLabel,
  priorityOf,
  readCsv,
} from '../lib/csv.ts';
import type { TaskFilter, TaskImportRow } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import {
  ExportButton,
  ImportButton,
  memberEmails,
  membersByEmailAndName,
} from '../components/Transfer.tsx';

/** The columns an import reads, by the headers an export writes (and Mongolian ones). */
const COLUMNS = {
  name: ['name', 'title', 'task', 'нэр'],
  description: ['description', 'тайлбар'],
  status: ['status', 'төлөв'],
  priority: ['priority', 'зэрэглэл'],
  assignee: ['assignee', 'assigned to', 'хариуцагч'],
  project: ['project', 'төсөл'],
  tags: ['tags', 'labels', 'шошго'],
  startDate: ['start date', 'start', 'эхлэх огноо'],
  targetDate: ['target date', 'due date', 'due', 'дуусах огноо'],
  estimate: ['estimate', 'points', 'оноо'],
} as const;

/**
 * A CSV file's rows as the import takes them. The assignee is a team member's email or name
 * (`members` maps both, lower case, to ids); an unknown one is left out.
 */
const readTaskImport = (text: string, members: Map<string, string>) => {
  const rows: TaskImportRow[] = [];
  const skipped: { line: number; message: string }[] = [];

  for (const { line, get } of readCsv(text, COLUMNS)) {
    const name = get('name');
    const estimate = Number(get('estimate'));

    if (name) {
      rows.push({
        line,
        name: name.slice(0, 500),
        description: descriptionBlocks(get('description')),
        statusName: get('status'),
        priority: priorityOf(get('priority')),
        assigneeId: members.get(get('assignee')?.toLowerCase() ?? ''),
        projectName: get('project'),
        tagNames: listOf(get('tags')).slice(0, 20),
        startDate: dateOf(get('startDate')),
        targetDate: dateOf(get('targetDate')),
        estimatePoint: Number.isInteger(estimate) && get('estimate') ? estimate : undefined,
      });
    } else {
      skipped.push({ line, message: 'No name' });
    }
  }

  return { rows, skipped };
};

/** Every task the filters match, a page of 1000 at a time, at most 20 pages. */
const allTasks = async (
  filter: TaskFilter,
  cursor?: string,
  page = 0,
): Promise<Awaited<ReturnType<typeof orpc.tasks.export.call>>['items']> => {
  const { sort: _sort, ...rest } = filter;
  const { items, nextCursor } = await orpc.tasks.export.call({ ...rest, cursor, limit: 1000 });

  if (!nextCursor || page + 1 >= 20) return items;

  return [...items, ...(await allTasks(filter, nextCursor, page + 1))];
};

const exportRows = async (filter: TaskFilter) => {
  const tasks = await allTasks(filter);
  const emails = await memberEmails(tasks.map((task) => task.assigneeId));

  return tasks.map((task) => ({
    Number: `${task.team}-${task.number}`,
    Name: task.name,
    Status: task.status,
    Priority: priorityLabel(task.priority),
    Assignee: (task.assigneeId && emails.get(task.assigneeId)) || '',
    Project: task.project ?? '',
    Tags: task.tags.join(', '),
    'Start date': dayOf(task.startDate),
    'Target date': dayOf(task.targetDate),
    Estimate: task.estimatePoint ?? '',
    Description: descriptionText(task.description),
    'Created at': new Date(task.createdAt).toISOString(),
  }));
};

/**
 * Export the tasks the list shows; Import into the page's team (a file with a Name column,
 * the others named as an export names them).
 */
export const TasksTransfer = ({
  filter,
  teamId,
  name,
}: {
  filter: TaskFilter;
  teamId?: string;
  name: string;
}) => {
  const me = useMe();

  return (
    <>
      {teamId && me.can('task.create') && (
        <ImportButton
          name={name}
          read={async (text) => readTaskImport(text, await membersByEmailAndName())}
          send={(rows) => orpc.tasks.import.call({ teamId, rows })}
          invalidate={orpc.tasks.key()}
        />
      )}
      <ExportButton name={name} rows={() => exportRows(filter)} />
    </>
  );
};
