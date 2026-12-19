import { IconInbox, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  DisplayMenu,
  ListFilter,
  PageContainer,
  PageHeader,
  Switch,
  useListDisplay,
  useCurrentRecord,
  useListFilterParams,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { contactSearchQueries, memberQueries } from '@erxes/core-contract/client';
import { useSetAtom } from 'jotai';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { EmptyState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { useWide } from '~/lib/useWide.ts';
import { orpc } from '~/orpc.ts';
import { reviewAtom, TRIAGE_TYPE } from './record/triageRecord.ts';
import { TriageList, type TriageViewProps, useTriages } from './TriageList.tsx';
import { TriageTable } from './TriageTable.tsx';
import { useTriageFields } from './useTriageFields.ts';
import { useTriageKeys } from './useTriageKeys.ts';

/** The list's name for its filter bar and Display menu, kept per browser. */
const LIST = 'operation-triage';

const DISPLAYS = ['list', 'table'] as const;

/** A switch among the bar's own controls: Show declined, Snoozed. */
const BarToggle = ({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (show: boolean) => void;
}) => (
  <div className="flex items-center gap-2">
    <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    {/* Native label: erxes-ui's Label is an uppercase form caption. */}
    <label htmlFor={id} className="text-xs text-muted-foreground">
      {label}
    </label>
  </div>
);

/** New request; an icon on a phone, where the header is narrow. */
const NewRequest = ({ onClick }: { onClick: () => void }) => {
  const { t } = useTranslation('operation');
  const wide = useWide();

  return (
    <Button
      size={wide ? 'default' : 'icon'}
      aria-label={wide ? undefined : t('new-request', 'New request')}
      onClick={onClick}
    >
      <IconPlus />
      {wide && t('new-request', 'New request')}
    </Button>
  );
};

/** The page title and its action. */
const TriageHeader = ({
  teamId,
  teamName,
  action,
}: {
  teamId: string;
  teamName: string | undefined;
  action: ReactNode;
}) => {
  const { t } = useTranslation('operation');

  return (
    <PageHeader>
      <PageHeader.Start>
        <AppBreadcrumb
          items={[
            {
              label: teamName
                ? t('team-triage', '{{team}} triage', { team: teamName })
                : t('triage', 'Triage'),
              to: paths.teamTriage(teamId),
              icon: IconInbox,
            },
          ]}
        />
      </PageHeader.Start>
      <PageHeader.End>{action}</PageHeader.End>
    </PageHeader>
  );
};

/** The requests in the chosen view. */
const TriageView = (props: TriageViewProps) => {
  const [view] = useListDisplay(LIST, DISPLAYS);

  return view === 'table' ? <TriageTable {...props} /> : <TriageList {...props} />;
};

/** The requests under the bar, opening in core's panel; j/k move through them, a and d review. */
const TriageBody = ({
  teamId,
  teamKey,
  action,
}: {
  teamId: string;
  teamKey: string;
  action: ReactNode;
}) => {
  const { t } = useTranslation('operation');
  const { open } = useOpenRecord();
  const shown = useCurrentRecord();
  const setReview = useSetAtom(reviewAtom);
  const bar = useListFilterParams();
  const [showDeclined, setShowDeclined] = useState(false);
  const [snoozed, setSnoozed] = useState(false);
  const current = shown?.contentType === TRIAGE_TYPE ? shown.contentId : null;
  const triages = useTriages({ teamId, includeDeclined: showDeclined, snoozed, ...bar });
  const ids = (triages.data?.pages ?? []).flatMap((page) => page.items.map((item) => item.id));

  const openTriage = (id: string) => open({ contentType: TRIAGE_TYPE, contentId: id });

  const review = (mode: 'accept' | 'decline') => (id: string) => {
    setReview({ id, mode });
    open({ contentType: TRIAGE_TYPE, contentId: id });
  };

  useTriageKeys({
    ids,
    current,
    enabled: ids.length > 0,
    onOpen: openTriage,
    onAccept: review('accept'),
    onDecline: review('decline'),
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewBar allLabel={t('all-requests', 'All requests')}>
        <ListFilter
          id={LIST}
          fields={useTriageFields()}
          members={memberQueries}
          contacts={contactSearchQueries}
          totalCount={triages.data?.pages[0]?.totalCount}
          totalCapped={triages.data?.pages[0]?.totalCapped}
        >
          <BarToggle
            id="triage-snoozed"
            label={t('show-snoozed', 'Snoozed')}
            checked={snoozed}
            onCheckedChange={setSnoozed}
          />
          <BarToggle
            id="triage-declined"
            label={t('show-declined', 'Show declined')}
            checked={showDeclined}
            onCheckedChange={setShowDeclined}
          />
          <DisplayMenu list={LIST} displays={DISPLAYS} />
        </ListFilter>
      </ViewBar>
      <TriageView
        triages={triages}
        teamKey={teamKey}
        current={current}
        filtered={Boolean(bar.filter || bar.search)}
        showDeclined={showDeclined}
        action={action}
        onOpen={openTriage}
      />
    </div>
  );
};

/** A team's incoming requests: each opens in core's panel, to read, accept or decline it. */
export const TriagePage = () => {
  const { t } = useTranslation('operation');
  const { teamId = '' } = useParams();
  const me = useMe();
  const { openNew } = useOpenRecord();
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: teamId } }));
  const off = team.data && !team.data.triageEnabled;

  useLive(['triages'], [orpc.triages.list.key()]);

  const newRequest = me.can('triage.create') && !off && (
    <NewRequest onClick={() => openNew(TRIAGE_TYPE, { teamId })} />
  );

  return (
    <PageContainer>
      <TriageHeader teamId={teamId} teamName={team.data?.name} action={newRequest} />
      {off ? (
        <EmptyState
          icon={<IconInbox />}
          title={t('triage-off', 'Triage is off for this team')}
          description={t('triage-off-hint', 'Turn it on in the team settings to take requests.')}
        />
      ) : (
        <TriageBody
          key={teamId}
          teamId={teamId}
          teamKey={team.data?.key ?? ''}
          action={newRequest}
        />
      )}
    </PageContainer>
  );
};
