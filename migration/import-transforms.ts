import { ObjectId, type Db } from 'mongodb';
import { z } from 'zod';
import { CycleStatistics, Progress, ProgressChart } from '../api/src/db/columns.ts';

const NO_PROGRESS = { totalScope: 0, totalStartedScope: 0, totalCompletedScope: 0 };

/** What an old ended cycle saved: the chart as `chartData`, and `{}` as a cycle's progress without tasks. */
const OldCycleStatistics = z.object({
  chartData: ProgressChart,
  progress: Progress.partial(),
  progressByMember: CycleStatistics.shape.progressByMember,
  progressByProject: CycleStatistics.shape.progressByProject,
});

/** Reshapes an ended cycle's statistics into the shape `cycles.get` returns; others pass as they are. */
export const cycleStatistics = (document: Record<string, unknown>) => {
  if (document.statistics === undefined || document.statistics === null) return document;

  const { chartData, progress, ...byGroup } = OldCycleStatistics.parse(document.statistics);

  return {
    ...document,
    statistics: CycleStatistics.parse({
      ...byGroup,
      chart: chartData,
      progress: { ...NO_PROGRESS, ...progress },
    }),
  };
};

export const mergeTaskTags = (document: Record<string, unknown>) => {
  const ids = [document.tagIds, document.labelIds].flatMap((value) => {
    if (value === undefined || value === null) return [];

    if (!Array.isArray(value)) throw new Error('Expected tagIds/labelIds to be arrays');

    return value.map((id: unknown) => {
      if (id instanceof ObjectId) return id.toHexString();

      if (typeof id === 'string') return id;
      throw new Error('Expected a tag/label id to be a string or ObjectId');
    });
  });

  return { ...document, tagIds: [...new Set(ids)] };
};

export const noteContentType = async (document: Record<string, unknown>, source: Db) => {
  const { contentId, _id: noteId } = document;

  if (!(contentId instanceof ObjectId) && typeof contentId !== 'string') {
    throw new Error(`Note ${String(noteId)} has no valid contentId`);
  }

  const ids: (string | ObjectId)[] = [contentId];

  if (contentId instanceof ObjectId) ids.push(contentId.toHexString());
  else if (/^[a-f\d]{24}$/i.test(contentId)) ids.push(new ObjectId(contentId));

  const matches: string[] = [];

  for (const [collection, type] of [
    ['operation_tasks', 'task'],
    ['operation_projects', 'project'],
    ['operation_triage', 'triage'],
  ] as const) {
    const parent = await source
      .collection<{ _id: string | ObjectId }>(collection)
      .findOne({ _id: { $in: ids } }, { projection: { _id: 1 } });

    if (parent) matches.push(type);
  }

  if (matches.length !== 1) {
    throw new Error(
      `Note ${String(noteId)}: expected one parent for ${String(contentId)}, found ${matches.length}`,
    );
  }

  return { ...document, contentType: matches[0] };
};
