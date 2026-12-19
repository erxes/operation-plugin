import { IconPlus, IconTargetArrow } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  Input,
  PageContainer,
  PageHeader,
  Skeleton,
  useFormat,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { ProgressBar } from '~/components/Progress.tsx';
import { HealthMark } from '~/components/projectIcons.tsx';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { percent } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { type Member, useMembers } from '~/lib/members.ts';
import type { Initiative } from '~/lib/types.ts';
import { InitiativeStatusIcon } from './initiativeStatus.tsx';
import { useInitiativeChanges, useInitiatives } from './useInitiatives.ts';

/** A name, then straight to the new initiative's page to fill in the rest. */
const NewInitiative = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const { create } = useInitiativeChanges();

  return (
    <form
      aria-label={t('new-initiative', 'New initiative')}
      className="flex items-center gap-2 border-b p-3"
      onSubmit={(event) => {
        event.preventDefault();

        if (!name.trim()) return;

        create.mutate(
          { name: name.trim() },
          { onSuccess: (initiative) => void navigate(paths.initiative(initiative.id)) },
        );
      }}
    >
      <Input
        aria-label={t('initiative-name', 'Initiative name')}
        placeholder={t('initiative-name', 'Initiative name')}
        className="h-8 min-w-0 flex-1"
        maxLength={500}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && onClose()}
      />
      <Button type="submit" size="sm" disabled={!name.trim() || create.isPending}>
        {t('create', 'Create')}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onClose}>
        {t('cancel', 'Cancel')}
      </Button>
    </form>
  );
};

/** One initiative: status, name, health, projects, progress, target date and owner. */
const InitiativeRow = ({
  initiative,
  owner,
}: {
  initiative: Initiative;
  owner: Member | undefined;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const { progress } = initiative;

  return (
    <li className="flex h-11 items-center gap-3 border-b px-3 text-sm hover:bg-muted/50">
      <InitiativeStatusIcon status={initiative.status} />
      <Link
        to={paths.initiative(initiative.id)}
        className="min-w-0 flex-1 truncate font-medium hover:underline"
      >
        {initiative.name}
      </Link>
      {initiative.health && <HealthMark health={initiative.health} label />}
      <span className="hidden w-28 text-xs text-muted-foreground sm:inline">
        {t('initiative-projects', '{{count}} projects', { count: initiative.projectCount })}
      </span>
      <span className="hidden w-24 md:inline">
        <ProgressBar progress={progress} />
      </span>
      <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
        {percent(progress.totalCompletedScope, progress.totalScope)}%
      </span>
      <span className="hidden w-24 text-xs text-muted-foreground lg:inline">
        {initiative.targetDate && format.date(initiative.targetDate, 'MMM d, yyyy')}
      </span>
      <MemberAvatar member={owner} pending={Boolean(initiative.ownerId)} />
    </li>
  );
};

/**
 * Initiatives: goals above projects, each with its projects' progress and its worst open
 * project's health. Active ones first, then planned, then completed.
 */
export const InitiativesPage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const initiatives = useInitiatives();
  const owners = useMembers((initiatives.data ?? []).map((initiative) => initiative.ownerId));
  const [adding, setAdding] = useState(false);

  const newButton = me.can('project.create') && !adding && (
    <Button onClick={() => setAdding(true)}>
      <IconPlus />
      {t('new-initiative', 'New initiative')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('initiatives', 'Initiatives'),
                to: paths.initiatives,
                icon: IconTargetArrow,
              },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>{newButton}</PageHeader.End>
      </PageHeader>
      {adding && <NewInitiative onClose={() => setAdding(false)} />}
      {initiatives.error ? (
        <ErrorState error={initiatives.error} retry={() => void initiatives.refetch()} />
      ) : initiatives.isPending ? (
        <div className="flex flex-col gap-2 p-3" aria-busy>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-11" />
          ))}
        </div>
      ) : initiatives.data.length === 0 ? (
        !adding && (
          <EmptyState
            icon={<IconTargetArrow />}
            title={t('no-initiatives', 'No initiatives yet')}
            description={t(
              'no-initiatives-hint',
              'Group projects under a goal to see how the whole plan is going.',
            )}
            action={newButton}
          />
        )
      ) : (
        <ul
          aria-label={t('initiatives', 'Initiatives')}
          className="min-h-0 flex-1 overflow-y-auto hide-scroll"
        >
          {initiatives.data.map((initiative) => (
            <InitiativeRow
              key={initiative.id}
              initiative={initiative}
              owner={owners.get(initiative.ownerId ?? '')}
            />
          ))}
        </ul>
      )}
    </PageContainer>
  );
};
