import { editorText } from 'erxes-ui';
import Papa from 'papaparse';
import { PRIORITIES } from './types.ts';

/**
 * The rows of a CSV file by column: each header that matches one of a column's names
 * (any case) fills that column. `line` is the row's line in the file, the header being 1.
 */
export const readCsv = <C extends string>(text: string, columns: Record<C, readonly string[]>) => {
  const columnOf = (header: string) => {
    const wanted = header.trim().toLowerCase();

    return Object.entries<readonly string[]>(columns).find(([, names]) =>
      names.includes(wanted),
    )?.[0];
  };

  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => columnOf(header) ?? header,
  });

  return parsed.data.map((record, index) => ({
    line: index + 2,
    get: (column: C) => unescapeFormula(record[column]?.trim() ?? '') || undefined,
  }));
};

/** A cell's list: values split on commas or semicolons. */
export const listOf = (text: string | undefined) =>
  (text ?? '')
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter(Boolean);

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * A cell's date, or undefined when it isn't one. `YYYY-MM-DD` is that day's local midnight, as the
 * date pickers save it, so a file exported here imports to the same days.
 */
export const dateOf = (text: string | undefined) => {
  if (!text) return undefined;

  const day = DAY.exec(text);
  const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(text);

  return Number.isNaN(date.getTime()) ? undefined : date;
};

const two = (part: number) => String(part).padStart(2, '0');

/** The local day as `YYYY-MM-DD`, the day the page shows, or empty. */
export const dayOf = (value: Date | string | null) => {
  if (!value) return '';

  const date = new Date(value);

  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

/** A priority by its English label or number (`Urgent`, `1`). */
export const priorityOf = (text: string | undefined) => {
  if (!text) return undefined;

  const wanted = text.toLowerCase();

  return PRIORITIES.find(
    ([value, , english]) => String(value) === wanted || english.toLowerCase() === wanted,
  )?.[0];
};

/** A priority's English label, as a file reads it. */
export const priorityLabel = (priority: number) =>
  PRIORITIES.find(([value]) => value === priority)?.[2] ?? '';

/**
 * A spreadsheet of rows, CSV with a byte-order mark so Excel reads it as UTF-8. A cell that
 * starts like a formula (`=`, `+`, `-`, `@`) gets a leading `'` so a spreadsheet shows it as
 * text; `readCsv` takes it off again.
 */
export const toCsv = (rows: Record<string, string | number>[]) =>
  `﻿${Papa.unparse(rows, { newline: '\r\n', escapeFormulae: true })}`;

/** A cell `toCsv` guarded against formulas, as it was. */
const unescapeFormula = (text: string) => (/^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text);

/** A stored description (block JSON, or HTML from older records) as plain text, for a file. */
export const descriptionText = (content: string | null | undefined) =>
  content ? editorText(content) : '';

/**
 * A file's description as the editor stores it: block JSON, a paragraph per line, so the
 * lines survive (the editor reads plain text as HTML, which joins them).
 */
export const descriptionBlocks = (text: string | undefined) => {
  if (!text) return undefined;

  return JSON.stringify(
    text.split(/\r?\n/).map((line) => ({
      id: crypto.randomUUID(),
      type: 'paragraph',
      props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
      content: line ? [{ type: 'text', text: line, styles: {} }] : [],
      children: [],
    })),
  );
};

/** Saves the text as a file in the browser's downloads. */
export const download = (name: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');

  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
};

/**
 * Sends batches one after another, adding up what each created and the rows it refused. A batch
 * the API refuses whole counts as refused rows, so the batches before it still report what they
 * created and the ones after it still go.
 */
export const inBatches = async <T extends { line: number }>(
  batches: T[][],
  send: (batch: T[]) => Promise<{ created: number; errors: { line: number; message: string }[] }>,
  done = { created: 0, errors: [] as { line: number; message: string }[] },
): Promise<typeof done> => {
  const [batch, ...rest] = batches;

  if (!batch) return done;

  const result = await send(batch).catch((error: unknown) => ({
    created: 0,
    errors: batch.map(({ line }) => ({
      line,
      message: error instanceof Error ? error.message : String(error),
    })),
  }));

  return inBatches(rest, send, {
    created: done.created + result.created,
    errors: [...done.errors, ...result.errors],
  });
};
