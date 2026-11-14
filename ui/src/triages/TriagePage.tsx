import { IconInbox, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, cn, PageContainer, PageHeader, Switch } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../components/States.tsx';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import type { Team } from '../lib/types.ts';
import { useWide } from '../lib/useWide.ts';
import { orpc } from '../orpc.ts';
import { TriageDetail } from './TriageDetail.tsx';
import { TriageCreateDialog } from './TriageDialogs.tsx';
import { TriageList, useTriages } from './TriageList.tsx';

/** The declined toggle and New request. */
const TriageActions = ({
  showDeclined,
  onShowDeclinedChange,
  onCreate,
}: {
  showDeclined: boolean;
  onShowDeclinedChange: (show: boolean) => void;
  onCreate: () => void;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();

  return (
    <>
      <div className="flex items-center gap-2">
        <Switch
          id="triage-declined"
          checked={showDeclined}
          onCheckedChange={onShowDeclinedChange}
        />
        {/* Native label: erxes-ui's Label is an uppercase form caption. */}
        <label htmlFor="triage-declined" className="text-xs text-muted-foreground">
          {t('show-declined', 'Show declined')}
        </label>
      </div>
      {me.can('triage.create') && (
        <Button onClick={onCreate}>
          <IconPlus />
          {t('new-request', 'New request')}
        </Button>
      )}
    </>
  );
};

/** The picked request, with a way back to the list on a phone, or a hint to pick one. */
const TriagePane = ({
  selected,
  team,
  wide,
  onBack,
}: {
  selected: string | null;
  team: Team | undefined;
  wide: boolean;
  onBack: () => void;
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
          <TriageDetail key={selected} id={selected} team={team} />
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

/** A team's incoming requests: pick one to read, accept or decline it. */
export const TriagePage = () => {
  const { t } = useTranslation('operation');
  const { teamId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [showDeclined, setShowDeclined] = useState(false);
  const [creating, setCreating] = useState(false);
  const selected = params.get('triage');
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: teamId } }));
  const triages = useTriages(teamId, showDeclined);
  const wide = useWide();
  const select = (id: string | null) => setParams(id ? { triage: id } : {});

  useLive(['triages'], [orpc.triages.key()]);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <IconInbox />
          <h1 className="truncate text-sm font-semibold">
            {team.data
              ? t('team-triage', '{{team}} triage', { team: team.data.name })
              : t('triage', 'Triage')}
          </h1>
        </PageHeader.Start>
        <PageHeader.End>
          <TriageActions
            showDeclined={showDeclined}
            onShowDeclinedChange={setShowDeclined}
            onCreate={() => setCreating(true)}
          />
        </PageHeader.End>
      </PageHeader>
      {team.data && !team.data.triageEnabled ? (
        <EmptyState
          icon={<IconInbox />}
          title={t('triage-off', 'Triage is off for this team')}
          description={t('triage-off-hint', 'Turn it on in the team settings to take requests.')}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* Side by side when wide; on a phone, the list or the picked request. */}
          <div
            className={cn(
              'min-h-0 flex-col overflow-y-auto border-r',
              wide ? 'flex w-80 shrink-0' : selected ? 'hidden' : 'flex w-full',
            )}
          >
            <TriageList triages={triages} selected={selected} onSelect={select} />
          </div>
          <TriagePane
            selected={selected}
            team={team.data}
            wide={wide}
            onBack={() => select(null)}
          />
        </div>
      )}
      <TriageCreateDialog
        teamId={teamId}
        open={creating}
        onOpenChange={setCreating}
        onCreated={select}
      />
    </PageContainer>
  );
};
