import { usePreviousHotkeyScope, useScopedHotkeys } from 'erxes-ui';
import { useEffect } from 'react';

/** The tasks page's keys work while it is shown and no dialog has taken over. */
export const TASKS_SCOPE = 'operation-tasks';

export const useTasksScope = () => {
  const { setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope } =
    usePreviousHotkeyScope();

  useEffect(() => {
    setHotkeyScopeAndMemorizePreviousScope(TASKS_SCOPE);

    return goBackToPreviousHotkeyScope;
  }, [setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope]);
};

/** Each row's name, in the order shown. */
const rowLinks = () => [...document.querySelectorAll<HTMLElement>('[data-task-row]')];

/** Focus moves `step` rows from the focused one (or to the first). */
const moveFocus = (step: number) => {
  const all = rowLinks();
  const at = all.findIndex((link) => link === document.activeElement);
  const next = all[at === -1 ? 0 : Math.min(Math.max(at + step, 0), all.length - 1)];

  next?.focus();
  next?.scrollIntoView({ block: 'nearest' });
};

/**
 * A list's or table's keys, as in Linear: `j`/`k` next and previous row, `x`
 * selects the focused row, Escape clears the selection.
 */
export const useRowKeys = ({
  toggle,
  clear,
}: {
  toggle: (id: string) => void;
  clear: () => void;
}) => {
  useScopedHotkeys('j', () => moveFocus(1), TASKS_SCOPE);
  useScopedHotkeys('k', () => moveFocus(-1), TASKS_SCOPE);
  useScopedHotkeys('escape', clear, TASKS_SCOPE, [clear], { preventDefault: false });

  useScopedHotkeys(
    'x',
    () => {
      const id = document.activeElement?.closest<HTMLElement>('[data-task-row]')?.dataset.taskRow;

      if (id) toggle(id);
    },
    TASKS_SCOPE,
    [toggle],
  );
};
