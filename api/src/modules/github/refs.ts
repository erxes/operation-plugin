// How a pull request names tasks: `ENG-12` (a team's key and a task's number) in its title or
// branch (`eng-12-fix-sign-in`), or after a keyword in its description ("Fixes ENG-12"). Every
// name closes the task when the pull request merges, unless a word such as "refs" comes before
// it; in the description only keyword names count, so mentions there link nothing.

/** A key of letters or digits (any script) and a number, standing alone. */
const REF = /(?<![\p{L}\p{N}_-])([\p{L}\p{N}]{1,4})-(\d{1,9})(?![\p{L}\p{N}_])/gu;

const CLOSING = /(?:^|\s)(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s*$/iu;

const RELATED =
  /(?:^|\s)(?:refs?|references?|related\s+to|relates\s+to|part\s+of|towards|contributes\s+to)\s*:?\s*$/iu;

/** `ENG-12` as a team key and a task number. */
export type TaskRef = { key: string; number: number };

/** Each task a pull request names, by `KEY-number`, and whether merging it closes the task. */
export type PullRefs = Map<string, TaskRef & { closes: boolean }>;

const add = (refs: PullRefs, ref: TaskRef, closes: boolean) => {
  const id = `${ref.key}-${ref.number}`;
  const known = refs.get(id);

  refs.set(id, { ...ref, closes: closes || Boolean(known?.closes) });
};

/** Names in `text` with what comes before each on its line. */
const namesIn = (text: string) =>
  Array.from(text.matchAll(REF), (match) => ({
    ref: { key: (match[1] ?? '').toUpperCase(), number: Number(match[2]) },
    before: text.slice(text.lastIndexOf('\n', match.index) + 1, match.index),
  }));

export const pullRefs = (pull: { title: string; body?: string | null; branch: string }) => {
  const refs: PullRefs = new Map();

  for (const { ref, before } of [...namesIn(pull.title), ...namesIn(pull.branch)]) {
    add(refs, ref, !RELATED.test(before));
  }

  for (const { ref, before } of namesIn(pull.body ?? '')) {
    if (CLOSING.test(before)) add(refs, ref, true);
    else if (RELATED.test(before)) add(refs, ref, false);
  }

  return refs;
};
