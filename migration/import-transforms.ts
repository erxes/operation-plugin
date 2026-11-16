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

  const matches: ('task' | 'project' | 'triage')[] = [];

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

  const [contentType] = matches;

  if (matches.length !== 1 || !contentType) {
    throw new Error(
      `Note ${String(noteId)}: expected one parent for ${String(contentId)}, found ${matches.length}`,
    );
  }

  return { ...document, contentType };
};

type Inline = { type: string; text?: string; content?: Inline[]; props?: { fullName?: string } };

type Block = { content?: Inline[] | { type: string }; children?: Block[] };

const InlineSchema: z.ZodType<Inline> = z.lazy(() =>
  z.object({
    type: z.string(),
    text: z.string().optional(),
    content: z.array(InlineSchema).optional(),
    props: z.object({ fullName: z.string().optional() }).optional(),
  }),
);

const BlockSchema: z.ZodType<Block> = z.lazy(() =>
  z.object({
    content: z.union([z.array(InlineSchema), z.object({ type: z.string() })]).optional(),
    children: z.array(BlockSchema).optional(),
  }),
);

const Blocks = z.array(BlockSchema);

/** An inline run as text: its text, a link's words, a mention as `@name`. */
const inlineText = (inline: Inline): string => {
  if (inline.type === 'mention') return `@${inline.props?.fullName ?? ''}`;

  return inline.text ?? (inline.content ?? []).map(inlineText).join('');
};

/** A block and the blocks nested under it, a line each. */
const blockLines = (block: Block): string[] => [
  Array.isArray(block.content) ? block.content.map(inlineText).join('') : '',
  ...(block.children ?? []).flatMap(blockLines),
];

/**
 * An old note's content as core's plain-text note body. The old editor saved its blocks as JSON
 * (BlockNote); anything else is kept as written.
 */
export const noteText = (content: string) => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch {
    return content.trim();
  }

  const blocks = Blocks.safeParse(parsed).data;

  return blocks ? blocks.flatMap(blockLines).join('\n').trim() : content.trim();
};
