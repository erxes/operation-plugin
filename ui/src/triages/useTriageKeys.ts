import { usePreviousHotkeyScope, useScopedHotkeys } from 'erxes-ui';
import { useEffect, useRef } from 'react';

const SCOPE = 'operation-triage';

/** An open menu keeps its arrow keys. */
const inMenu = (event: KeyboardEvent) =>
  event.target instanceof HTMLElement && Boolean(event.target.closest('[role="menu"]'));

/**
 * The triage list's keys: j/k or the arrows move through the requests, a
 * accepts and d declines the picked one. Off while a dialog is open; typing
 * in a field or the editor never triggers them.
 */
export const useTriageKeys = ({
  ids,
  selected,
  enabled,
  onSelect,
  onAccept,
  onDecline,
}: {
  ids: string[];
  selected: string | null;
  enabled: boolean;
  onSelect: (id: string) => void;
  onAccept: () => void;
  onDecline: () => void;
}) => {
  // A pick commits in a router transition, which waits for the request to
  // load; keys pressed meanwhile move on from the last pick, kept here.
  const current = useRef(selected);

  useEffect(() => {
    current.current = selected;
  }, [selected]);

  const { setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope } =
    usePreviousHotkeyScope();

  useEffect(() => {
    setHotkeyScopeAndMemorizePreviousScope(SCOPE);

    return goBackToPreviousHotkeyScope;
  }, [setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope]);

  const options = { enabled, enableOnContentEditable: false, ignoreEventWhen: inMenu };

  const move = (step: number) => {
    const picked = current.current;
    const index = picked ? ids.indexOf(picked) : -1;
    const next = ids[Math.min(Math.max(index + step, 0), ids.length - 1)];

    if (!next) return;

    current.current = next;
    onSelect(next);
  };

  /** Accept and decline wait until the picked request is the one shown. */
  const shown = () => Boolean(current.current) && current.current === selected;

  useScopedHotkeys('j, down', () => move(1), SCOPE, [ids, onSelect], options);
  useScopedHotkeys('k, up', () => move(-1), SCOPE, [ids, onSelect], options);
  useScopedHotkeys('a', () => shown() && onAccept(), SCOPE, [selected, onAccept], options);
  useScopedHotkeys('d', () => shown() && onDecline(), SCOPE, [selected, onDecline], options);
};
