import { usePreviousHotkeyScope, useScopedHotkeys } from 'erxes-ui';
import { type RefObject, useEffect } from 'react';

const SCOPE = 'operation-tasks';

/** The row or card links in `root`, in the order shown. */
const links = (root: HTMLElement | null) => [
  ...(root?.querySelectorAll<HTMLElement>('[data-row-link], [data-task-card]') ?? []),
];

/** Focus moves `step` rows from the focused one (or to the first). */
const moveFocus = (root: HTMLElement | null, step: number) => {
  const all = links(root);
  const focused = document.activeElement;
  const at = all.findIndex((link) => link === focused || link.contains(focused));
  const next = all[at === -1 ? 0 : Math.min(Math.max(at + step, 0), all.length - 1)];

  next?.focus();
  next?.scrollIntoView({ block: 'nearest' });
};

/** The task id of the row that holds focus. */
const focusedTask = () =>
  document.activeElement?.closest<HTMLElement>('[data-task-row]')?.dataset.taskRow;

/**
 * A list's keys, as in Linear: `c` new task, `/` search, `j`/`k` next and
 * previous row (Enter opens it), `x` selects it, Escape clears the selection.
 * They pause while a dialog is open (`enabled`); typing in a field never triggers them.
 */
export const useTaskKeys = ({
  root,
  search,
  enabled,
  onCreate,
  onToggle,
  onClear,
}: {
  root: RefObject<HTMLElement | null>;
  search: RefObject<HTMLInputElement | null>;
  enabled: boolean;
  onCreate?: () => void;
  onToggle: (id: string) => void;
  onClear: () => void;
}) => {
  const { setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope } =
    usePreviousHotkeyScope();

  useEffect(() => {
    setHotkeyScopeAndMemorizePreviousScope(SCOPE);

    return goBackToPreviousHotkeyScope;
  }, [setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope]);

  const options = { enabled };

  useScopedHotkeys('c', () => onCreate?.(), SCOPE, [onCreate], {
    enabled: enabled && Boolean(onCreate),
  });
  useScopedHotkeys('slash', () => search.current?.focus(), SCOPE, [], options);
  useScopedHotkeys('j', () => moveFocus(root.current, 1), SCOPE, [], options);
  useScopedHotkeys('k', () => moveFocus(root.current, -1), SCOPE, [], options);
  useScopedHotkeys('escape', onClear, SCOPE, [onClear], { ...options, preventDefault: false });

  useScopedHotkeys(
    'x',
    () => {
      const id = focusedTask();

      if (id) onToggle(id);
    },
    SCOPE,
    [onToggle],
    options,
  );
};
