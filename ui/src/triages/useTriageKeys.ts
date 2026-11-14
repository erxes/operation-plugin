import { useEffect, useRef } from 'react';

/** Typing in a field, an editor or a menu keeps its keys. */
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || Boolean(target.closest('input, textarea, select, [role="menu"]')));

/**
 * The triage list's keys: j/k or the arrows move through the requests, a
 * accepts and d declines the picked one. Off while a dialog is open.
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

  useEffect(() => {
    if (!enabled) return undefined;

    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;

      const picked = current.current;
      const index = picked ? ids.indexOf(picked) : -1;
      const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[event.key];

      if (step) {
        const next = ids[Math.min(Math.max(index + step, 0), ids.length - 1)];

        if (next) {
          event.preventDefault();
          current.current = next;
          onSelect(next);
        }

        return;
      }

      // Accept and decline wait until the picked request is the one shown.
      if (!picked || picked !== selected) return;

      if (event.key === 'a') {
        event.preventDefault();
        onAccept();
      }

      if (event.key === 'd') {
        event.preventDefault();
        onDecline();
      }
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [ids, selected, enabled, onSelect, onAccept, onDecline]);
};
