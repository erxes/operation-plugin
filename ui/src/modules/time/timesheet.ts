import type { TimeReport } from '~/lib/types.ts';

// A week's report as the timesheet lays it out: one group per member, one row per task, a cell
// per day, with totals along both.

type ReportTask = TimeReport['tasks'][number];

export type TimesheetRow = {
  task: ReportTask;
  days: Map<string, number>;
  total: number;
};

export type TimesheetGroup = {
  memberId: string;
  rows: TimesheetRow[];
  days: Map<string, number>;
  total: number;
};

const add = (days: Map<string, number>, day: string, seconds: number) =>
  days.set(day, (days.get(day) ?? 0) + seconds);

/** Members with the most time first; each member's tasks by team and number. */
export const timesheetOf = (report: TimeReport) => {
  const tasks = new Map(report.tasks.map((task) => [task.id, task]));
  const groups = new Map<string, TimesheetGroup>();

  for (const row of report.rows) {
    const task = tasks.get(row.taskId);

    if (!task) continue;

    const group: TimesheetGroup = groups.get(row.memberId) ?? {
      memberId: row.memberId,
      rows: [],
      days: new Map(),
      total: 0,
    };

    groups.set(row.memberId, group);

    let line = group.rows.find((existing) => existing.task.id === task.id);

    if (!line) {
      line = { task, days: new Map(), total: 0 };
      group.rows.push(line);
    }

    add(line.days, row.day, row.seconds);
    add(group.days, row.day, row.seconds);
    line.total += row.seconds;
    group.total += row.seconds;
  }

  const sorted = [...groups.values()].toSorted((a, b) => b.total - a.total);

  for (const group of sorted) {
    group.rows.sort(
      (a, b) => a.task.teamId.localeCompare(b.task.teamId) || a.task.number - b.task.number,
    );
  }

  return sorted;
};

/** Each day's total across every member. */
export const dayTotals = (groups: TimesheetGroup[]) => {
  const days = new Map<string, number>();

  for (const group of groups) {
    for (const [day, seconds] of group.days) add(days, day, seconds);
  }

  return days;
};
