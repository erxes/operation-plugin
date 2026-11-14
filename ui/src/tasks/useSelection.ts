import { useState } from 'react';

/**
 * The tasks picked for a bulk change. `order` is the list as shown, so a
 * shift-click picks every task between the last one clicked and this one.
 * Tasks that leave the list (deleted, filtered out) drop out of the selection.
 */
export const useSelection = (order: string[]) => {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const shown = new Set(order);
  const ids = [...picked].filter((id) => shown.has(id));

  /** `rows` is the order on screen (groups, folded ones left out); a range follows it. */
  const toggle = (id: string, range: boolean, rows: string[] = order) => {
    const next = new Set(ids);
    const on = !next.has(id);
    const from = anchor ? rows.indexOf(anchor) : -1;
    const to = rows.indexOf(id);

    const span =
      range && from !== -1 && to !== -1
        ? rows.slice(Math.min(from, to), Math.max(from, to) + 1)
        : [id];

    for (const each of span) {
      if (on) next.add(each);
      else next.delete(each);
    }

    setPicked(next);
    setAnchor(id);
  };

  /** Picks all of `group`, or clears them when all are picked. */
  const toggleAll = (group: string[]) => {
    const next = new Set(ids);
    const all = group.every((id) => next.has(id));

    for (const id of group) {
      if (all) next.delete(id);
      else next.add(id);
    }

    setPicked(next);
  };

  const clear = () => {
    setPicked(new Set());
    setAnchor(null);
  };

  return { ids, has: (id: string) => picked.has(id), toggle, toggleAll, clear };
};

export type Selection = ReturnType<typeof useSelection>;
