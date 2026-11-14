import { useEffect, useRef } from 'react';

/**
 * `run(value)` after `delay` ms without another call, and right away when the
 * page goes (so the last keystrokes of a description aren't lost).
 */
export const useDebounced = <T>(save: (value: T) => void, delay = 800) => {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<{ value: T } | null>(null);
  const latest = useRef(save);

  useEffect(() => {
    latest.current = save;
  });

  useEffect(
    () => () => {
      clearTimeout(timer.current);

      if (pending.current) latest.current(pending.current.value);
    },
    [],
  );

  return (value: T) => {
    pending.current = { value };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      pending.current = null;
      latest.current(value);
    }, delay);
  };
};
