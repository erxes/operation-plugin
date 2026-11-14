import { useSyncExternalStore } from 'react';

// core-ui's stylesheet has only the Tailwind classes core-ui uses, and few of
// its breakpoint variants; layouts that switch at a width ask here instead.

const QUERY = '(min-width: 768px)';

const subscribe = (onChange: () => void) => {
  const media = window.matchMedia(QUERY);

  media.addEventListener('change', onChange);

  return () => media.removeEventListener('change', onChange);
};

/** True from tablet width up. */
export const useWide = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches);
