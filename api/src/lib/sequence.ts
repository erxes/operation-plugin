/**
 * Async work that must run one step at a time. `no-await-in-loop` is on, so a
 * loop that queries per item is a lint error: batch it with `inArray` or a
 * set-based update. This helper is for the loops that are sequential on
 * purpose, so every one of them can be found by name.
 */

/**
 * Runs `run` on each item, each after the previous one finished: savepoints,
 * a hash chain, commit order, or a remote that must not get them all at once.
 * The first error stops it.
 */
export const inOrder = <T>(items: Iterable<T>, run: (item: T, index: number) => Promise<unknown>) =>
  Array.from(items).reduce<Promise<void>>(async (previous, item, index) => {
    await previous;
    await run(item, index);
  }, Promise.resolve());
