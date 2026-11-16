import { PageContainer, PageHeader, ScrollArea } from 'erxes-ui';
import type { ComponentProps, ReactNode } from 'react';
import { PageTitle } from '../components/PageTitle.tsx';

/**
 * A settings page as core lays out Profile: the breadcrumb, then cards in one
 * scrolling column that a form's Save bar sticks to the bottom of.
 */
export const SettingsPage = ({
  crumbs,
  actions,
  children,
}: {
  crumbs: ComponentProps<typeof PageTitle>['items'];
  /** Buttons at the right of the header. */
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <PageContainer>
    <PageHeader>
      <PageHeader.Start>
        <PageTitle items={crumbs} />
      </PageHeader.Start>
      {actions && <PageHeader.End>{actions}</PageHeader.End>}
    </PageHeader>
    <ScrollArea className="flex-1">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">{children}</div>
    </ScrollArea>
  </PageContainer>
);
