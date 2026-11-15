import type { Icon } from '@tabler/icons-react';
import { cn, PageHeader, ScrollArea, Tabs } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useWide } from '../lib/useWide.ts';

export type RecordTab = { value: string; label: string; icon: Icon; content: ReactNode };

const OVERVIEW = 'overview';

/** A record page's header: the breadcrumb ending in the record's name, then its actions. */
export const RecordPageHeader = ({
  breadcrumb,
  actions,
}: {
  breadcrumb: ReactNode;
  actions?: ReactNode;
}) => (
  <PageHeader variant="wrap">
    <PageHeader.Start
      variant="flush"
      className="min-w-0 flex-1 basis-64 [&_nav]:min-w-0 [&_ol]:flex-nowrap [&_li]:min-w-0 [&>div]:shrink-0"
    >
      {breadcrumb}
    </PageHeader.Start>
    {actions && <PageHeader.End className="ml-auto min-w-0 max-w-full">{actions}</PageHeader.End>}
  </PageHeader>
);

/** A tab's content, scrolling on its own. */
export const RecordScroll = ({ children }: { children: ReactNode }) => (
  <ScrollArea className="min-h-0 flex-1">{children}</ScrollArea>
);

/** A record's tab bar, inside a `Tabs`. Lines up with a page's filter row: h-9 plus its 1px rule. */
export const RecordTabBar = ({ tabs }: { tabs: RecordTab[] }) => {
  const { t } = useTranslation('operation');

  return (
    <div className="box-content flex h-9 min-w-0 flex-none items-center gap-1 overflow-hidden border-b bg-background px-3">
      <Tabs.List
        aria-label={t('record-navigation', 'Record navigation')}
        variant="flush"
        className="h-full min-w-0"
      >
        {tabs.map((tab) => (
          <Tabs.Trigger key={tab.value} value={tab.value} size="sm">
            <tab.icon className="size-4 shrink-0" aria-hidden />
            {tab.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </div>
  );
};

/** Each tab's content, kept mounted so a tab keeps its scroll and edits. */
export const RecordTabPanels = ({ tabs }: { tabs: RecordTab[] }) =>
  tabs.map((tab) => (
    <Tabs.Content
      key={tab.value}
      value={tab.value}
      keepMounted
      fade={false}
      className="min-h-0 min-w-0 flex-1 flex-col not-data-hidden:flex data-hidden:hidden"
    >
      {tab.content}
    </Tabs.Content>
  ));

/**
 * A record on its own page, laid out as web lays out a customer's: the
 * overview column (its header row, then the fields) beside the tabs. On a
 * phone the overview comes first, then the tab bar and the open tab.
 */
export const RecordPageTabs = ({
  overviewHeader,
  overview,
  tabs,
  value,
  onValueChange,
}: {
  overviewHeader: ReactNode;
  overview: ReactNode;
  tabs: RecordTab[];
  value: string;
  onValueChange: (value: string) => void;
}) => {
  const wide = useWide();
  // Web's record column: 24rem beside the tabs; on a phone, full width above them.
  const cssVariables: Record<`--${string}`, string> = { '--panel-width': wide ? '24rem' : 'auto' };

  return (
    <Tabs
      value={value}
      onValueChange={(next: unknown) => typeof next === 'string' && onValueChange(next)}
      className={cn('flex min-h-0 min-w-0 flex-1', wide ? 'flex-row' : 'flex-col')}
    >
      {/* The overview shows beside whichever tab is open, so it is never hidden. */}
      <Tabs.Content
        value={OVERVIEW}
        keepMounted
        hidden={false}
        inert={false}
        variant="aside"
        fade={false}
        style={cssVariables}
        className={cn(
          'flex min-h-0 min-w-0 flex-col',
          wide ? 'w-(--panel-width) shrink-0' : 'flex-1',
        )}
      >
        <div className="box-content flex h-9 min-w-0 flex-none items-center gap-2 border-b px-3">
          {overviewHeader}
        </div>
        {overview}
      </Tabs.Content>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <RecordTabBar tabs={tabs} />
        <RecordTabPanels tabs={tabs} />
      </div>
    </Tabs>
  );
};
