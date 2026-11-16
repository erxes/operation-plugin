import { IconCheck, IconX } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Button, Editor, Kbd, Skeleton, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { PriorityPicker, TagsPicker } from '../components/pickers.tsx';
import { PropertyRow } from '../components/PropertyRow.tsx';
import { ErrorState } from '../components/States.tsx';
import { TitleInput } from '../components/TitleInput.tsx';
import { Feed } from '../feed/Feed.tsx';
import { taskRef } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';
import { memberName, useMembers } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { STATUS_TYPES, type Team, type Triage } from '../lib/types.ts';
import { useDebounced } from '../lib/useDebounced.ts';
import { orpc } from '../orpc.ts';

export const DECLINED = STATUS_TYPES.cancelled;

export type TriageDialog = 'accept' | 'decline' | null;

const keys = () => [orpc.triages.key(), orpc.activities.key()];

/** The request's number and state, with Decline and Accept and their keys. */
const TriageToolbar = ({
  item,
  team,
  onDialog,
}: {
  item: Triage;
  team: Team;
  onDialog: (dialog: TriageDialog) => void;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const declined = item.status === DECLINED;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
      <span className="text-xs text-muted-foreground tabular-nums">
        {taskRef(team.name, item.number)}
      </span>
      {declined && (
        <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
          {t('declined', 'Declined')}
        </span>
      )}
      <div className="ml-auto flex gap-2">
        {!declined && me.can('triage.update') && (
          <Button variant="outline" size="sm" onClick={() => onDialog('decline')}>
            <IconX />
            {t('decline', 'Decline')}
            <Kbd>D</Kbd>
          </Button>
        )}
        {me.can('triage.convert') && (
          <Button size="sm" onClick={() => onDialog('accept')}>
            <IconCheck />
            {t('accept', 'Accept')}
            <Kbd>A</Kbd>
          </Button>
        )}
      </div>
    </div>
  );
};

/** While the request loads: the toolbar, title and property rows as blocks. */
const TriageSkeleton = () => (
  <div className="flex flex-col gap-4 p-4" aria-busy>
    <Skeleton className="h-8 w-full" />
    <Skeleton className="h-7 w-2/3" />
    <Skeleton className="h-4 w-1/3" />
    <Skeleton className="h-24 w-full" />
  </div>
);

/** Who asked and when; for a declined request, why it was declined. */
const TriageHeader = ({ item }: { item: Triage }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const author = useMembers([item.createdBy]).get(item.createdBy ?? '');

  return (
    <>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <MemberAvatar member={author} />
        {t('requested-by', 'Requested by {{name}} on {{date}}', {
          name: memberName(author) || t('someone', 'Someone'),
          date: format.dateTime(item.createdAt),
        })}
      </p>
      {item.status === DECLINED && (
        <Alert variant="warning">
          <IconX />
          <Alert.Title>{t('declined', 'Declined')}</Alert.Title>
          <Alert.Description>
            {item.declineReason || t('no-reason', 'No reason was given.')}
          </Alert.Description>
        </Alert>
      )}
    </>
  );
};

/** One request: its toolbar, name, properties, description and activity. */
export const TriageDetail = ({
  id,
  team,
  onDialog,
}: {
  id: string;
  team: Team;
  onDialog: (dialog: TriageDialog) => void;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const triage = useQuery(orpc.triages.get.queryOptions({ input: { id } }));
  const update = useMutation(orpc.triages.update.mutationOptions(useMutationHandlers(keys())));
  const saveDescription = useDebounced((description: string) => update.mutate({ id, description }));
  const canEdit = me.can('triage.update');

  if (triage.error) return <ErrorState error={triage.error} retry={() => void triage.refetch()} />;

  if (!triage.data) return <TriageSkeleton />;

  const item = triage.data;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto hide-scroll">
      <TriageToolbar item={item} team={team} onDialog={onDialog} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6">
        <TitleInput
          key={item.name}
          className="text-xl"
          value={item.name}
          disabled={!canEdit}
          onSave={(name) => update.mutate({ id, name })}
        />
        <TriageHeader item={item} />
        <div className="flex flex-col gap-1.5">
          <PropertyRow label={t('priority', 'Priority')}>
            <PriorityPicker
              variant="ghost"
              disabled={!canEdit}
              value={item.priority}
              onChange={(priority) => update.mutate({ id, priority: priority ?? 0 })}
            />
          </PropertyRow>
          <PropertyRow label={t('tags', 'Tags')}>
            <TagsPicker
              variant="ghost"
              disabled={!canEdit}
              values={item.tagIds}
              onChange={(tagIds) => update.mutate({ id, tagIds })}
            />
          </PropertyRow>
        </div>
        <div className="text-sm">
          <Editor
            key={item.id}
            initialContent={item.description ?? undefined}
            onChange={saveDescription}
            readonly={!canEdit}
            scope={`operation-triage-${item.id}`}
            className="h-auto min-h-24"
          />
        </div>
        <Feed contentType="triage" contentId={item.id} currentUserId={me.userId} />
      </div>
    </div>
  );
};
