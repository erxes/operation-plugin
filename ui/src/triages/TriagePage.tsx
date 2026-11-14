import { IconCheck, IconInbox, IconPlus, IconX } from '@tabler/icons-react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  cn,
  Dialog,
  Editor,
  Input,
  Label,
  PageContainer,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Textarea,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PriorityIcon } from '../components/icons.tsx';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { PriorityPicker, TagsPicker } from '../components/pickers.tsx';
import { PropertyRow } from '../components/PropertyRow.tsx';
import { EmptyState, ErrorState, Loading } from '../components/States.tsx';
import { Feed } from '../feed/Feed.tsx';
import { paths } from '../layout/paths.ts';
import { dateTime, taskRef } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { memberName, useMembers } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { STATUS_TYPE_LABELS, STATUS_TYPES, type Team, type Triage } from '../lib/types.ts';
import { useDebounced } from '../lib/useDebounced.ts';
import { useWide } from '../lib/useWide.ts';
import { orpc } from '../orpc.ts';

const DECLINED = STATUS_TYPES.cancelled;

const AcceptDialog = ({
  triage,
  open,
  onOpenChange,
}: {
  triage: Triage;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const [statusType, setStatusType] = useState<number>(STATUS_TYPES.backlog);
  const [reason, setReason] = useState('');
  const accept = useMutation(
    orpc.triages.accept.mutationOptions(
      useMutationHandlers([orpc.triages.key(), orpc.tasks.key()]),
    ),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('accept-triage', 'Accept as a task')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'accept-triage-hint',
              'The request becomes a task of this team, with the same number history.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            accept.mutate(
              { id: triage.id, statusType, reason: reason.trim() || undefined },
              {
                onSuccess: (task) => {
                  onOpenChange(false);
                  void navigate(paths.task(task.id));
                },
              },
            );
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="accept-status">{t('starts-in', 'Starts in')}</Label>
            <Select
              value={String(statusType)}
              onValueChange={(value) => setStatusType(Number(value))}
            >
              <Select.Trigger id="accept-status" className="h-8">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {[STATUS_TYPES.backlog, STATUS_TYPES.unstarted, STATUS_TYPES.started].map(
                  (type) => {
                    const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

                    return (
                      <Select.Item key={type} value={String(type)}>
                        {t(key, english)}
                      </Select.Item>
                    );
                  },
                )}
              </Select.Content>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="accept-reason">{t('accept-note', 'Note (optional)')}</Label>
            <Textarea
              id="accept-reason"
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('accept-note-hint', 'Why it was accepted, for whoever picks it up')}
            />
          </div>
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={accept.isPending}>
              <IconCheck />
              {t('accept', 'Accept')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};

const CreateDialog = ({
  teamId,
  open,
  onOpenChange,
  onCreated,
}: {
  teamId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (id: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const [name, setName] = useState('');
  const [priority, setPriority] = useState(0);
  const create = useMutation(
    orpc.triages.create.mutationOptions(useMutationHandlers([orpc.triages.key()])),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('new-request', 'New request')}</Dialog.Title>
          <Dialog.Description>
            {t('new-request-hint', 'The team reviews it in triage before it becomes a task.')}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            create.mutate(
              { teamId, name: name.trim(), priority },
              {
                onSuccess: (triage) => {
                  setName('');
                  setPriority(0);
                  onOpenChange(false);
                  onCreated(triage.id);
                },
              },
            );
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="triage-name">{t('name', 'Name')}</Label>
            <Input
              id="triage-name"
              required
              maxLength={500}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <PriorityPicker
            variant="outline"
            className="self-start"
            value={priority}
            onChange={(next) => setPriority(next ?? 0)}
          />
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {t('submit-request', 'Submit request')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};

const TriageDetail = ({ id, team }: { id: string; team: Team }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [accepting, setAccepting] = useState(false);
  const triage = useQuery(orpc.triages.get.queryOptions({ input: { id } }));
  const keys = [orpc.triages.key(), orpc.activities.key()];
  const update = useMutation(orpc.triages.update.mutationOptions(useMutationHandlers(keys)));
  const decline = useMutation(orpc.triages.decline.mutationOptions(useMutationHandlers(keys)));
  const saveDescription = useDebounced((description: string) => update.mutate({ id, description }));
  const author = useMembers([triage.data?.createdBy]).get(triage.data?.createdBy ?? '');

  if (triage.error) return <ErrorState error={triage.error} />;

  if (!triage.data) return <Loading />;

  const item = triage.data;
  const declined = item.status === DECLINED;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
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
              onClick={() => decline.mutate({ id })}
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
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6">
        <h2 className="text-xl font-semibold">{item.name}</h2>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <MemberAvatar member={author} size="xs" />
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
      <AcceptDialog triage={item} open={accepting} onOpenChange={setAccepting} />
    </div>
  );
};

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
  const triages = useInfiniteQuery(
    orpc.triages.list.infiniteOptions({
      input: (cursor: string | undefined) => ({
        teamId,
        cursor,
        limit: 50,
        includeDeclined: showDeclined,
      }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
  const list = triages.data?.pages.flatMap((page) => page.items) ?? [];
  const authors = useMembers(list.map((item) => item.createdBy));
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
          <div className="flex items-center gap-2">
            <Switch id="triage-declined" checked={showDeclined} onCheckedChange={setShowDeclined} />
            {/* Native label: erxes-ui's Label is an uppercase form caption. */}
            <label htmlFor="triage-declined" className="text-xs text-muted-foreground">
              {t('show-declined', 'Show declined')}
            </label>
          </div>
          {me.can('triage.create') && (
            <Button onClick={() => setCreating(true)}>
              <IconPlus />
              {t('new-request', 'New request')}
            </Button>
          )}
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
            {triages.error && <ErrorState error={triages.error} />}
            {triages.isPending && (
              <div className="flex flex-col gap-2 p-3">
                {[0, 1, 2, 3].map((index) => (
                  <Skeleton key={index} className="h-14" />
                ))}
              </div>
            )}
            {!triages.isPending && list.length === 0 && (
              <EmptyState
                icon={<IconInbox />}
                title={t('triage-empty', 'Nothing to triage')}
                description={t('triage-empty-hint', 'New requests to this team land here.')}
              />
            )}
            <ul>
              {list.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => select(item.id)}
                    aria-current={selected === item.id ? 'true' : undefined}
                    className={cn(
                      'flex w-full flex-col gap-1 border-b px-3 py-2.5 text-left hover:bg-accent/50',
                      selected === item.id && 'bg-accent',
                      item.status === DECLINED && 'opacity-60',
                    )}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <PriorityIcon priority={item.priority} />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <MemberAvatar member={authors.get(item.createdBy ?? '')} size="xs" />
                      {dateTime(item.createdAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {triages.hasNextPage && (
              <Button variant="ghost" className="m-3" onClick={() => void triages.fetchNextPage()}>
                {t('load-more', 'Load more')}
              </Button>
            )}
          </div>
          <div className={cn('min-h-0 flex-1 flex-col', wide || selected ? 'flex' : 'hidden')}>
            {selected && team.data ? (
              <>
                {!wide && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="m-1 self-start"
                    onClick={() => select(null)}
                  >
                    {t('back-to-triage', 'Back to triage')}
                  </Button>
                )}
                <TriageDetail key={selected} id={selected} team={team.data} />
              </>
            ) : (
              <EmptyState
                icon={<IconInbox />}
                title={t('pick-request', 'Pick a request')}
                description={t(
                  'pick-request-hint',
                  'Read it, then accept it as a task or decline it.',
                )}
              />
            )}
          </div>
        </div>
      )}
      <CreateDialog teamId={teamId} open={creating} onOpenChange={setCreating} onCreated={select} />
    </PageContainer>
  );
};
