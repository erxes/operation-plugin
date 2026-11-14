import { IconCheck, IconX } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Editor } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { PriorityPicker, TagsPicker } from '../components/pickers.tsx';
import { PropertyRow } from '../components/PropertyRow.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { Feed } from '../feed/Feed.tsx';
import { dateTime, taskRef } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';
import { memberName, useMembers } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { STATUS_TYPES, type Team, type Triage } from '../lib/types.ts';
import { useDebounced } from '../lib/useDebounced.ts';
import { orpc } from '../orpc.ts';
import { AcceptDialog } from './TriageDialogs.tsx';

export const DECLINED = STATUS_TYPES.cancelled;

const keys = () => [orpc.triages.key(), orpc.activities.key()];

/** The request's number and state, with Decline and Accept. */
const TriageToolbar = ({ item, team }: { item: Triage; team: Team }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [accepting, setAccepting] = useState(false);
  const decline = useMutation(orpc.triages.decline.mutationOptions(useMutationHandlers(keys())));
  const declined = item.status === DECLINED;

  return (
    <>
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
            <Button
              variant="outline"
              size="sm"
              disabled={decline.isPending}
              onClick={() => decline.mutate({ id: item.id })}
            >
              <IconX />
              {t('decline', 'Decline')}
            </Button>
          )}
          {me.can('triage.convert') && (
            <Button size="sm" onClick={() => setAccepting(true)}>
              <IconCheck />
              {t('accept', 'Accept')}
            </Button>
          )}
        </div>
      </div>
      <AcceptDialog triage={item} open={accepting} onOpenChange={setAccepting} />
    </>
  );
};

/** One request: its toolbar, properties, description and activity. */
export const TriageDetail = ({ id, team }: { id: string; team: Team }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const triage = useQuery(orpc.triages.get.queryOptions({ input: { id } }));
  const update = useMutation(orpc.triages.update.mutationOptions(useMutationHandlers(keys())));
  const saveDescription = useDebounced((description: string) => update.mutate({ id, description }));
  const author = useMembers([triage.data?.createdBy]).get(triage.data?.createdBy ?? '');

  if (triage.error) return <ErrorState error={triage.error} />;

  if (!triage.data) return <Loading />;

  const item = triage.data;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <TriageToolbar item={item} team={team} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6">
        <h2 className="text-xl font-semibold">{item.name}</h2>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <MemberAvatar member={author} />
          {t('requested-by', 'Requested by {{name}} on {{date}}', {
            name: memberName(author) || t('someone', 'Someone'),
            date: dateTime(item.createdAt),
          })}
        </p>
        <div className="flex flex-col gap-1.5">
          <PropertyRow label={t('priority', 'Priority')}>
            <PriorityPicker
              variant="ghost"
              disabled={!me.can('triage.update')}
              value={item.priority}
              onChange={(priority) => update.mutate({ id, priority: priority ?? 0 })}
            />
          </PropertyRow>
          <PropertyRow label={t('tags', 'Tags')}>
            <TagsPicker
              variant="ghost"
              disabled={!me.can('triage.update')}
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
            readonly={!me.can('triage.update')}
            scope={`operation-triage-${item.id}`}
            className="h-auto min-h-24"
          />
        </div>
        <Feed contentType="triage" contentId={item.id} currentUserId={me.userId} />
      </div>
    </div>
  );
};
