import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { publishEvent, publishEvents, subjectOf } from '#/db/core-functions.ts';
import type { projects } from '#/db/schema.ts';
import {
  about,
  fieldChanges,
  type RecordEvent,
  type TimelineActor,
  type TrackedFields,
} from '#/modules/timeline.ts';

// What happens to a project, published in the transaction that changes it, on the project's
// timeline (`operation.project`). Created also names its customer or company.

type Project = typeof projects.$inferSelect;

/** The project's own page, where its timeline is. */
export const projectLink = (id: string) => `/operation/projects/${id}`;

const fieldsOf = ({
  orgId: _org,
  description: _text,
  propertiesData: _values,
  id,
  ...project
}: Project) => ({ projectId: id, ...project });

const aboutProject = (actor: TimelineActor, project: Project, event: RecordEvent) =>
  about(
    actor,
    {
      entityType: TIMELINES.project,
      id: project.id,
      link: projectLink(project.id),
      fields: fieldsOf(project),
    },
    event,
  );

export const publishProjectCreated = (tx: Tx, actor: TimelineActor, project: Project) =>
  publishEvent(
    tx,
    aboutProject(actor, project, {
      type: EVENTS.projectCreated,
      summary: `Project ${project.name} created`,
      dedupeKey: `project:${project.id}:created`,
      ...subjectOf(project),
    }),
  );

const FIELDS = [
  ['description', 'description'],
  ['icon', 'icon'],
  ['status', 'status'],
  ['priority', 'priority'],
  ['teamIds', 'teams'],
  ['tagIds', 'tags'],
  ['leadId', 'lead'],
  ['memberIds', 'members'],
  ['customerId', 'customer'],
  ['companyId', 'company'],
  ['startDate', 'start date'],
  ['targetDate', 'target date'],
  ['propertiesData', 'properties'],
] as const satisfies TrackedFields<Project>;

export const publishProjectChanges = (
  tx: Tx,
  actor: TimelineActor,
  project: Project,
  before: Project,
) =>
  publishEvents(
    tx,
    fieldChanges(EVENTS.projectChanged, before, project, FIELDS).map((event) =>
      aboutProject(actor, project, event),
    ),
  );

/** A milestone added to or removed from the project. */
export const publishMilestone = (
  tx: Tx,
  actor: TimelineActor,
  project: Project,
  milestone: { id: string; name: string },
  change: 'added' | 'removed',
) =>
  publishEvent(
    tx,
    aboutProject(actor, project, {
      type: change === 'added' ? EVENTS.milestoneCreated : EVENTS.milestoneRemoved,
      payload: { milestoneId: milestone.id, milestoneName: milestone.name },
      summary:
        change === 'added'
          ? `Added the milestone ${milestone.name}`
          : `Removed the milestone ${milestone.name}`,
    }),
  );
