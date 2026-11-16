import { IconInbox, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, cn, PageContainer, PageHeader, Switch } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router-dom';
import { PageTitle } from '../components/PageTitle.tsx';
import { EmptyState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import type { Team } from '../lib/types.ts';
import { useWide } from '../lib/useWide.ts';
import { orpc } from '../orpc.ts';
import { DeclineDialog } from './DeclineDialog.tsx';
import { DECLINED, TriageDetail, type TriageDialog } from './TriageDetail.tsx';
import { AcceptDialog, TriageCreateDialog } from './TriageDialogs.tsx';
import { TriageList, useTriages } from './TriageList.tsx';
import { useTriageKeys } from './useTriageKeys.ts';

/** The declined toggle. */
const DeclinedToggle = ({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (show: boolean) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex items-center gap-2">
      <Switch id="triage-declined" checked={checked} onCheckedChange={onCheckedChange} />
      {/* Native label: erxes-ui's Label is an uppercase form caption. */}
      <label htmlFor="triage-declined" className="text-xs text-muted-foreground">
        {t('show-declined', 'Show declined')}
      </label>
    </div>
  );
};

/** New request; an icon on a phone, where the header is narrow. */
const NewRequest = ({ wide, onClick }: { wide: boolean; onClick: () => void }) => {
  const { t } = useTranslation('operation');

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

/** The picked request, with a way back to the list on a phone, or a hint to pick one. */
const TriagePane = ({
  selected,
  team,
  wide,
  onBack,
  onDialog,
}: {
  selected: string | null;
  team: Team | undefined;
  wide: boolean;
  onBack: () => void;
  onDialog: (dialog: TriageDialog) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <div className={cn('min-h-0 flex-1 flex-col', wide || selected ? 'flex' : 'hidden')}>
      {selected && team ? (
        <>
          {!wide && (
            <Button variant="ghost" size="sm" className="m-1 self-start" onClick={onBack}>
              {t('back-to-triage', 'Back to triage')}
            </Button>
          )}
          <TriageDetail key={selected} id={selected} team={team} onDialog={onDialog} />
        </>
      ) : (
        <EmptyState
          icon={<IconInbox />}
          title={t('pick-request', 'Pick a request')}
          description={t('pick-request-hint', 'Read it, then accept it as a task or decline it.')}
        />
      )}
    </div>
  );
};

/** Accept and Decline for the picked request, from its buttons or the a and d keys. */
const useTriageDialogs = (
  ids: string[],
  selected: string | null,
  select: (id: string | null) => void,
) => {
  const me = useMe();
  const [dialog, setDialog] = useState<TriageDialog>(null);

  const picked = useQuery({
    ...orpc.triages.get.queryOptions({ input: { id: selected ?? '' } }),
    enabled: Boolean(selected),
  });

  const open = (next: TriageDialog) => {
    if (next === 'accept' && !me.can('triage.convert')) return;

    if (next === 'decline' && (!me.can('triage.update') || picked.data?.status === DECLINED)) {
      return;
    }

    setDialog(next);
  };

  // The next request, or the one before when the last was handled.
  const advance = () => {
    const index = selected ? ids.indexOf(selected) : -1;

    select(ids[index + 1] ?? ids[index - 1] ?? null);
  };

  return { dialog, setDialog, open, advance, triage: picked.data };
};

/** Side by side with the request when wide; on a phone, the list or the picked request. */
const ListColumn = ({
  wide,
  hidden,
  children,
}: {
  wide: boolean;
  hidden: boolean;
  children: ReactNode;
}) => (
  <div
    className={cn(
      'min-h-0 flex-col overflow-y-auto hide-scroll border-r',
      wide ? 'flex w-80 shrink-0' : hidden ? 'hidden' : 'flex w-full',
    )}
  >
    {children}
  </div>
);

/** The page title and its actions. */
const TriageHeader = ({
  teamId,
  teamName,
  actions,
}: {
  teamId: string;
  teamName: string | undefined;
  actions: ReactNode;
}) => {
  const { t } = useTranslation('operation');

  return (
    <PageHeader>
      <PageHeader.Start>
        <PageTitle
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
      <PageHeader.End>{actions}</PageHeader.End>
    </PageHeader>
  );
};

/** Accept and Decline for the picked request, once it has loaded. */
const PickedDialogs = ({ dialogs }: { dialogs: ReturnType<typeof useTriageDialogs> }) =>
  dialogs.triage ? (
    <>
      <AcceptDialog
        triage={dialogs.triage}
        open={dialogs.dialog === 'accept'}
        onOpenChange={(open) => dialogs.setDialog(open ? 'accept' : null)}
        onDone={dialogs.advance}
      />
      <DeclineDialog
        triage={dialogs.triage}
        open={dialogs.dialog === 'decline'}
        onOpenChange={(open) => dialogs.setDialog(open ? 'decline' : null)}
        onDone={dialogs.advance}
      />
    </>
  ) : null;

/** A team's incoming requests: pick one to read, accept or decline it. */
export const TriagePage = () => {
  const { t } = useTranslation('operation');
  const { teamId = '' } = useParams();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [showDeclined, setShowDeclined] = useState(false);
  const [creating, setCreating] = useState(false);
  const selected = params.get('triage');
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: teamId } }));
  const triages = useTriages(teamId, showDeclined);
  const ids = (triages.data?.pages ?? []).flatMap((page) => page.items.map((item) => item.id));
  const wide = useWide();
  const select = (id: string | null) => setParams(id ? { triage: id } : {});
  const dialogs = useTriageDialogs(ids, selected, select);
  const off = team.data && !team.data.triageEnabled;

  useLive(['triages'], [orpc.triages.key()]);
  useTriageKeys({
    ids,
    selected,
    enabled: !off && !creating && !dialogs.dialog,
    onSelect: select,
    onAccept: () => dialogs.open('accept'),
    onDecline: () => dialogs.open('decline'),
  });

  const newRequest = me.can('triage.create') && !off && (
    <NewRequest wide={wide} onClick={() => setCreating(true)} />
  );

  return (
    <PageContainer>
      <TriageHeader
        teamId={teamId}
        teamName={team.data?.name}
        actions={
          <>
            <DeclinedToggle checked={showDeclined} onCheckedChange={setShowDeclined} />
            {newRequest}
          </>
        }
      />
      {off ? (
        <EmptyState
          icon={<IconInbox />}
          title={t('triage-off', 'Triage is off for this team')}
          description={t('triage-off-hint', 'Turn it on in the team settings to take requests.')}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          <ListColumn wide={wide} hidden={!wide && Boolean(selected)}>
            <TriageList
              triages={triages}
              teamName={team.data?.name ?? ''}
              selected={selected}
              showDeclined={showDeclined}
              wide={wide}
              action={newRequest}
              onSelect={select}
            />
          </ListColumn>
          <TriagePane
            selected={selected}
            team={team.data}
            wide={wide}
            onBack={() => select(null)}
            onDialog={dialogs.open}
          />
        </div>
      )}
      <PickedDialogs dialogs={dialogs} />
      <TriageCreateDialog
        teamId={teamId}
        open={creating}
        onOpenChange={setCreating}
        onCreated={select}
      />
    </PageContainer>
  );
};
