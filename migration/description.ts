import { z } from 'zod';

// Task descriptions. Operation stores BlockNote blocks as JSON text, and its editor also loads
// HTML, so old 1.x cards keep their HTML with their checklists and attachments added below it,
// in the HTML BlockNote itself exports. 3.x tasks already hold blocks: a GitHub issue link is
// added as one more paragraph.

const escape = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export interface Checklist {
  title: string | null;
  items: { content: string; checked: boolean }[];
}

export interface Attachment {
  url: string;
  name: string | null;
}

/** Heading over a card's attachment links, in the organisation's language (Mongolian). */
const ATTACHMENTS = 'Хавсралт';

const checklistHtml = ({ title, items }: Checklist) => {
  const rows = items.map(
    ({ content, checked }) =>
      `<li><input type="checkbox"${checked ? ' checked' : ''}><p>${escape(content)}</p></li>`,
  );

  return `${title ? `<h3>${escape(title)}</h3>` : ''}<ul>${rows.join('')}</ul>`;
};

const attachmentsHtml = (attachments: Attachment[]) => {
  const rows = attachments.map(
    ({ url, name }) => `<li><p><a href="${escape(url)}">${escape(name ?? url)}</a></p></li>`,
  );

  return `<h3>${ATTACHMENTS}</h3><ul>${rows.join('')}</ul>`;
};

/** A 1.x card's HTML description with its checklists and attachments below; `null` if all empty. */
export const cardDescription = (
  html: string | null,
  checklists: Checklist[],
  attachments: Attachment[],
) => {
  const parts = [
    html ?? '',
    ...checklists.filter((list) => list.items.length > 0 || list.title).map(checklistHtml),
    attachments.length > 0 ? attachmentsHtml(attachments) : '',
  ].filter(Boolean);

  return parts.length > 0 ? parts.join('') : null;
};

const Blocks = z.array(z.record(z.string(), z.unknown()));

/** The blocks in `stored`, or `null` when it isn't block JSON. */
const blocksOf = (stored: string | null) => {
  if (!stored?.startsWith('[')) return null;

  try {
    const parsed = Blocks.safeParse(JSON.parse(stored));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const linkBlock = (href: string, text: string) => ({
  type: 'paragraph',
  props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
  content: [{ type: 'link', href, content: [{ type: 'text', text, styles: {} }] }],
  children: [],
});

/**
 * A 3.x description (block JSON) with a link to its GitHub issue added, when it had one.
 * An empty document (`[]`) becomes `null`. Text that isn't block JSON is kept as it is.
 */
export const taskDescription = (
  stored: string | null,
  issue: { url: string | null; repo: string | null; number: number | null | undefined },
) => {
  const blocks = blocksOf(stored);

  if (!issue.url) {
    if (blocks) return blocks.length > 0 ? JSON.stringify(blocks) : null;

    return stored;
  }

  const label = issue.repo && issue.number ? `GitHub ${issue.repo}#${issue.number}` : issue.url;
  const link = linkBlock(issue.url, label);

  if (blocks) return JSON.stringify([...blocks, link]);

  // Plain text or HTML: the editor reads HTML, so the link goes in as HTML too.
  return `${stored ?? ''}<p><a href="${escape(issue.url)}">${escape(label)}</a></p>`;
};
