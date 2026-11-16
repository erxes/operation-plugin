import { usePreviousHotkeyScope, useScopedHotkeys } from 'erxes-ui';
import { useEffect } from 'react';

const SCOPE = 'operation-triage';

/** An open menu keeps its arrow keys. */
const inMenu = (event: KeyboardEvent) =>
  event.target instanceof HTMLElement && Boolean(event.target.closest('[role="menu"]'));

/**
 * The triage list's keys: j/k or the arrows open the next or previous request in core's panel,
 * a and d start accepting or declining the open one there. Typing in a field or the editor
 * never triggers them.
 */
export const useTriageKeys = ({
  ids,
  current,
  enabled,
  onOpen,
  onAccept,
  onDecline,
}: {
  ids: string[];
  current: string | null;
  enabled: boolean;
  onOpen: (id: string) => void;
  onAccept: (id: string) => void;
  onDecline: (id: string) => void;
}) => {
  const { setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope } =
    usePreviousHotkeyScope();

  useEffect(() => {
    setHotkeyScopeAndMemorizePreviousScope(SCOPE);

    return goBackToPreviousHotkeyScope;
  }, [setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope]);

  const options = { enabled, enableOnContentEditable: false, ignoreEventWhen: inMenu };

  const move = (step: number) => {
    const index = current ? ids.indexOf(current) : -1;
    const next = ids[Math.min(Math.max(index + step, 0), ids.length - 1)];

    if (next) onOpen(next);
  };

  useScopedHotkeys('j, down', () => move(1), SCOPE, [ids, current, onOpen], options);
  useScopedHotkeys('k, up', () => move(-1), SCOPE, [ids, current, onOpen], options);
  useScopedHotkeys('a', () => current && onAccept(current), SCOPE, [current, onAccept], options);
  useScopedHotkeys('d', () => current && onDecline(current), SCOPE, [current, onDecline], options);
};
