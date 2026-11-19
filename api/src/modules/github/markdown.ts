import { z } from 'zod';

// A task's description (BlockNote blocks as JSON) as the Markdown of a GitHub issue: headings,
// lists, checklists, quotes, code, images and links with bold, italic, code and strikethrough.
// A description that isn't blocks (HTML from an imported issue) goes as its plain text.

type Inline = {
  type: string;
  text?: string;
  href?: string;
  styles?: Record<string, unknown>;
  content?: Inline[];
};

const InlineSchema: z.ZodType<Inline> = z.lazy(() =>
  z.object({
    type: z.string(),
    text: z.string().optional(),
    href: z.string().optional(),
    styles: z.record(z.string(), z.unknown()).optional(),
    content: z.array(InlineSchema).optional(),
  }),
);

type Block = { type: string; props: Record<string, unknown>; content: unknown; children: Block[] };

const BlockSchema: z.ZodType<Block> = z.lazy(() =>
  z.object({
    type: z.string(),
    props: z.record(z.string(), z.unknown()).default({}),
    content: z.unknown(),
    children: z.array(BlockSchema).default([]),
  }),
);

const Blocks = z.array(BlockSchema);

const MARKS: [string, string][] = [
  ['code', '`'],
  ['bold', '**'],
  ['italic', '_'],
  ['strike', '~~'],
];

const styled = (text: string, styles: Record<string, unknown> = {}) =>
  MARKS.reduce((out, [style, mark]) => (styles[style] && out ? `${mark}${out}${mark}` : out), text);

const inlineText = (content: unknown): string => {
  const items = z.array(InlineSchema).safeParse(content).data ?? [];

  return items
    .map((item) =>
      item.type === 'link'
        ? `[${inlineText(item.content)}](${item.href ?? ''})`
        : styled(item.text ?? '', item.styles),
    )
    .join('');
};

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** One block's line or lines, before its children. */
const lineOf = (block: Block, index: number): string => {
  const words = inlineText(block.content);

  switch (block.type) {
    case 'heading':
      return `${'#'.repeat(Math.min(Math.max(Number(block.props.level) || 1, 1), 6))} ${words}`;
    case 'bulletListItem':
      return `- ${words}`;
    case 'numberedListItem':
      return `${index + 1}. ${words}`;
    case 'checkListItem':
      return `- [${block.props.checked ? 'x' : ' '}] ${words}`;
    case 'quote':
      return `> ${words}`;
    case 'codeBlock':
      return `\`\`\`${text(block.props.language)}\n${words}\n\`\`\``;
    case 'image':
      return `![${text(block.props.caption)}](${text(block.props.url)})`;
    default:
      return words;
  }
};

const LIST = new Set(['bulletListItem', 'numberedListItem', 'checkListItem']);

const linesOf = (blocks: Block[], depth: number): string[] => {
  let number = 0;

  return blocks.flatMap((block) => {
    number = block.type === 'numberedListItem' ? number + 1 : 0;

    const own = lineOf(block, number - 1)
      .split('\n')
      .map((line) => `${'  '.repeat(depth)}${line}`);

    const gap = LIST.has(block.type) ? [] : [''];

    return [...own, ...gap, ...linesOf(block.children, depth + 1)];
  });
};

/** The description's blocks, or null for text that isn't block JSON. */
const blocksOf = (description: string) => {
  try {
    return Blocks.safeParse(JSON.parse(description)).data ?? null;
  } catch {
    return null;
  }
};

/** The description as Markdown; '' when it has no text. */
export const descriptionMarkdown = (description: string | null) => {
  if (!description?.trim()) return '';

  const blocks = blocksOf(description);

  if (!blocks)
    return description
      .replaceAll(/<[^>]*>/g, ' ')
      .replaceAll(/\s+/g, ' ')
      .trim();

  return linesOf(blocks, 0)
    .join('\n')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim();
};
