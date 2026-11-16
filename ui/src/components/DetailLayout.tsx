import { cn } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useWide } from '../lib/useWide.ts';

/**
 * A record page: the content with its properties at the side, each scrolling
 * on its own. On a phone the page scrolls as one column: `head` (the name and
 * description) first, then the properties, then the rest.
 */
export const DetailLayout = ({
  head,
  main,
  aside,
  asideWidth = '20rem',
  asideLabel,
}: {
  head?: ReactNode;
  main: ReactNode;
  aside: ReactNode;
  asideWidth?: string;
  asideLabel?: string;
}) => {
  const { t } = useTranslation('operation');
  const wide = useWide();

  const cssVariables: Record<`--${string}`, string> = {
    '--panel-width': wide ? asideWidth : 'auto',
    '--tile-height': '70vh',
  };

  const properties = (
    <aside
      aria-label={asideLabel ?? t('properties', 'Properties')}
      className={cn(
        'shrink-0 w-(--panel-width)',
        wide ? 'overflow-y-auto hide-scroll border-l' : 'border-t border-b',
      )}
      style={cssVariables}
    >
      {aside}
    </aside>
  );

  if (!wide) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto hide-scroll">
        {head}
        {properties}
        {/* A task list inside keeps a usable height under the properties. */}
        <main className="grid min-w-0 shrink-0" style={cssVariables}>
          <div aria-hidden className="col-start-1 row-start-1 h-(--tile-height)" />
          <div className="col-start-1 row-start-1 flex min-w-0 flex-col">{main}</div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto hide-scroll">
        {head}
        {main}
      </main>
      {properties}
    </div>
  );
};
