import { useListFilterParams } from 'erxes-ui';
import {
  ExportButton,
  ImportButton,
  memberEmails,
  membersByEmailAndName,
} from '../components/Transfer.tsx';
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
import { useMe } from '../lib/me.ts';
import { type ProjectImportRow, type ProjectSummary, STATUS_TYPE_LABELS } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** The columns an import reads, by the headers an export writes (and Mongolian ones). */
const COLUMNS = {
  name: ['name', 'project', 'нэр'],
  description: ['description', 'тайлбар'],
  status: ['status', 'төлөв'],
  priority: ['priority', 'зэрэглэл'],
  teams: ['teams', 'team', 'баг'],
  lead: ['lead', 'ахлагч'],
  tags: ['tags', 'labels', 'шошго'],
  startDate: ['start date', 'start', 'эхлэх огноо'],
  targetDate: ['target date', 'due date', 'due', 'дуусах огноо'],
} as const;

/** A project status by its English label or number (`In progress`, `1`); triage is no project's. */
const statusOf = (text: string | undefined) => {
  if (!text) return undefined;

  const wanted = text.toLowerCase();

  const found = Object.entries(STATUS_TYPE_LABELS).find(
    ([value, [, english]]) => value === wanted || english.toLowerCase() === wanted,
  )?.[0];

  const status = Number(found);

  return status >= 1 && status <= 5 ? status : undefined;
};

/** A CSV file's rows as the import takes them; the lead is a team member's email or name. */
const readProjectImport = (text: string, members: Map<string, string>) => {
  const rows: ProjectImportRow[] = [];
  const skipped: { line: number; message: string }[] = [];

  for (const { line, get } of readCsv(text, COLUMNS)) {
    const name = get('name');

    if (name) {
      rows.push({
        line,
        name: name.slice(0, 500),
        description: descriptionBlocks(get('description')),
        status: statusOf(get('status')),
        priority: priorityOf(get('priority')),
        teamNames: listOf(get('teams')),
        leadId: members.get(get('lead')?.toLowerCase() ?? ''),
        tagNames: listOf(get('tags')).slice(0, 20),
        startDate: dateOf(get('startDate')),
        targetDate: dateOf(get('targetDate')),
      });
    } else {
      skipped.push({ line, message: 'No name' });
    }
  }

  return { rows, skipped };
};

/** Every project the bar matches, 100 a page, at most 50 pages. */
const allProjects = async (
  input: { teamIds?: string[]; search?: string; filter?: string },
  cursor?: string,
  page = 0,
): Promise<ProjectSummary[]> => {
  const { items, nextCursor } = await orpc.projects.list.call({
    ...input,
    cursor,
    limit: 100,
    sort: 'name',
  });

  if (!nextCursor || page + 1 >= 50) return items;

  return [...items, ...(await allProjects(input, nextCursor, page + 1))];
};

const exportRows = async (input: Parameters<typeof allProjects>[0]) => {
  const [projects, teams, tags] = await Promise.all([
    allProjects(input),
    orpc.teams.list.call({}),
    orpc.tags.list.call({}),
  ]);

  const emails = await memberEmails(projects.map((project) => project.leadId));
  const teamNames = new Map(teams.map((team) => [team.id, team.name]));
  const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]));

  return projects.map((project) => ({
    Name: project.name,
    Status: STATUS_TYPE_LABELS[project.status]?.[1] ?? '',
    Priority: priorityLabel(project.priority),
    Teams: project.teamIds.flatMap((id) => teamNames.get(id) ?? []).join(', '),
    Lead: (project.leadId && emails.get(project.leadId)) || '',
    Tags: project.tagIds.flatMap((id) => tagNames.get(id) ?? []).join(', '),
    'Start date': dayOf(project.startDate),
    'Target date': dayOf(project.targetDate),
    Description: descriptionText(project.description),
    'Created at': new Date(project.createdAt).toISOString(),
  }));
};

/**
 * Export the projects the list shows; Import projects into the teams each row names, or the
 * page's team.
 */
export const ProjectsTransfer = ({ teamId, name }: { teamId?: string; name: string }) => {
  const me = useMe();
  const bar = useListFilterParams();
  const teamIds = teamId ? [teamId] : undefined;

  return (
    <>
      {me.can('project.create') && (
        <ImportButton
          name={name}
          read={async (text) => readProjectImport(text, await membersByEmailAndName())}
          send={(rows) => orpc.projects.import.call({ teamIds: teamIds ?? [], rows })}
          invalidate={orpc.projects.key()}
        />
      )}
      <ExportButton
        name={name}
        rows={() => exportRows({ teamIds, search: bar.search, filter: bar.filter })}
      />
    </>
  );
};
