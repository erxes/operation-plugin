import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  cycles,
  milestones,
  projects,
  statuses,
  tags,
  tasks,
  teamMembers,
  teams,
  templates,
  triages,
} from '../api/src/db/schema.ts';

// What the organisation's Operation tables hold: read once at the start, then kept up to date
// as rows are copied. Converters check references against it (a task's status, a milestone's
// project), so a row whose reference is missing is reported instead of refused by a foreign key.

/**
 * Numbers taken in each team (tasks, triages or cycles). The numbers the old documents carry
 * are reserved first, so a document whose number another already has gets one above them all
 * and never takes a number a later document carries.
 */
export class Numbers {
  readonly #used = new Map<string, Set<number>>();
  readonly #highest = new Map<string, number>();

  #raise(teamId: string, number: number) {
    this.#highest.set(teamId, Math.max(this.#highest.get(teamId) ?? 0, number));
  }

  /** A number an old document carries: no free number is handed out at or below it. */
  reserve(teamId: string, number: number | null | undefined) {
    if (number && Number.isInteger(number) && number > 0) this.#raise(teamId, number);
  }

  take(teamId: string, number: number) {
    const used = this.#used.get(teamId) ?? new Set<number>();

    used.add(number);
    this.#used.set(teamId, used);
    this.#raise(teamId, number);
  }

  /** `wanted` when it's a whole number above 0 and free, else one above every number seen. */
  claim(teamId: string, wanted: number | null | undefined) {
    const free =
      wanted && Number.isInteger(wanted) && wanted > 0 && !this.#used.get(teamId)?.has(wanted);

    const number = free ? wanted : (this.#highest.get(teamId) ?? 0) + 1;

    this.take(teamId, number);

    return number;
  }
}

export interface StatusInfo {
  teamId: string;
  type: number;
  order: number;
}

export class Target {
  readonly teams = new Set<string>();
  readonly members = new Set<string>();
  readonly statuses = new Map<string, StatusInfo>();
  readonly projects = new Set<string>();
  readonly milestones = new Set<string>();
  readonly cycles = new Set<string>();
  readonly activeCycleTeams = new Set<string>();
  readonly tasks = new Set<string>();
  readonly triages = new Set<string>();
  readonly templates = new Set<string>();
  /** Tag id by lower-case name: names are unique per organisation. */
  readonly tagsByName = new Map<string, string>();
  readonly tags = new Set<string>();
  readonly taskNumbers = new Numbers();
  readonly triageNumbers = new Numbers();
  readonly cycleNumbers = new Numbers();

  static memberKey(teamId: string, memberId: string) {
    return `${teamId}/${memberId}`;
  }

  /** Reads what the organisation already has. The importer runs as the owner, past row-level security. */
  static async load(db: NodePgDatabase, orgId: string) {
    const target = new Target();

    const [
      teamRows,
      memberRows,
      statusRows,
      projectRows,
      milestoneRows,
      cycleRows,
      taskRows,
      triageRows,
      templateRows,
      tagRows,
    ] = await Promise.all([
      db.select({ id: teams.id }).from(teams).where(eq(teams.orgId, orgId)),
      db
        .select({ teamId: teamMembers.teamId, memberId: teamMembers.memberId })
        .from(teamMembers)
        .where(eq(teamMembers.orgId, orgId)),
      db
        .select({
          id: statuses.id,
          teamId: statuses.teamId,
          type: statuses.type,
          order: statuses.order,
        })
        .from(statuses)
        .where(eq(statuses.orgId, orgId)),
      db.select({ id: projects.id }).from(projects).where(eq(projects.orgId, orgId)),
      db.select({ id: milestones.id }).from(milestones).where(eq(milestones.orgId, orgId)),
      db
        .select({
          id: cycles.id,
          teamId: cycles.teamId,
          number: cycles.number,
          isActive: cycles.isActive,
        })
        .from(cycles)
        .where(eq(cycles.orgId, orgId)),
      db
        .select({ id: tasks.id, teamId: tasks.teamId, number: tasks.number })
        .from(tasks)
        .where(eq(tasks.orgId, orgId)),
      db
        .select({ id: triages.id, teamId: triages.teamId, number: triages.number })
        .from(triages)
        .where(eq(triages.orgId, orgId)),
      db.select({ id: templates.id }).from(templates).where(eq(templates.orgId, orgId)),
      db.select({ id: tags.id, name: tags.name }).from(tags).where(eq(tags.orgId, orgId)),
    ]);

    for (const { id } of teamRows) target.teams.add(id);

    for (const { teamId, memberId } of memberRows) {
      target.members.add(Target.memberKey(teamId, memberId));
    }

    for (const { id, ...info } of statusRows) target.statuses.set(id, info);

    for (const { id } of projectRows) target.projects.add(id);

    for (const { id } of milestoneRows) target.milestones.add(id);

    for (const { id, teamId, number, isActive } of cycleRows) {
      target.cycles.add(id);
      target.cycleNumbers.take(teamId, number);

      if (isActive) target.activeCycleTeams.add(teamId);
    }

    for (const { id, teamId, number } of taskRows) {
      target.tasks.add(id);
      target.taskNumbers.take(teamId, number);
    }

    for (const { id, teamId, number } of triageRows) {
      target.triages.add(id);
      target.triageNumbers.take(teamId, number);
    }

    for (const { id } of templateRows) target.templates.add(id);

    for (const { id, name } of tagRows) target.addTag(id, name);

    return target;
  }

  addTag(id: string, name: string) {
    this.tags.add(id);

    if (!this.tagsByName.has(name.toLowerCase())) this.tagsByName.set(name.toLowerCase(), id);
  }
}
