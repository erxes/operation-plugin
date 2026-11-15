import { type ComponentType, lazy } from 'react';

/**
 * `React.lazy` for a named export, as web loads its pages: the page's chunk is
 * fetched the first time it renders, inside the nearest `Suspense`.
 */
export const lazyNamed = <K extends string, P extends object>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
) => lazy(async () => ({ default: (await load())[name] }));
