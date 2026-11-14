import { cn } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useWide } from '../lib/useWide.ts';

/**
 * A record page: the content with its properties at the side, each scrolling
 * on its own; on a phone, the properties come first and the page scrolls.
 */
export const DetailLayout = ({
  main,
  aside,
  asideWidth = '20rem',
  asideLabel,
}: {
  main: ReactNode;
  aside: ReactNode;
  asideWidth?: string;
  asideLabel?: string;
}) => {
  const { t } = useTranslation('operation');
  const wide = useWide();

  return (
    <div
      className={cn('flex min-h-0 flex-1', wide ? 'overflow-hidden' : 'flex-col overflow-y-auto')}
    >
      <main
        className={cn('flex min-w-0 flex-1 flex-col', wide && 'overflow-y-auto')}
        // A task list inside keeps a usable height under the properties.
        style={wide ? undefined : { order: 1, minHeight: '70vh' }}
      >
        {main}
      </main>
      <aside
        aria-label={asideLabel ?? t('properties', 'Properties')}
        className={cn('shrink-0', wide ? 'overflow-y-auto border-l' : 'border-b')}
        style={wide ? { width: asideWidth } : undefined}
      >
        {aside}
      </aside>
    </div>
  );
};
