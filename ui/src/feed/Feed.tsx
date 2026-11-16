import { IconTrash } from '@tabler/icons-react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Button, Editor, Skeleton, useConfirm, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { ErrorState } from '../components/States.tsx';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { type Member, memberName, useMembers } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Activity, Note } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { useTeamsById } from '../tasks/useTasks.ts';
import { ActivityLine } from './ActivityLine.tsx';
import { NoteComposer } from './NoteComposer.tsx';
import { useActivityRecords } from './useActivityRecords.ts';

const NoteCard = ({
  note,
  author,
  mine,
}: {
  note: Note;
  author: Member | undefined;
  mine: boolean;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.notes.remove.mutationOptions(
      useMutationHandlers([orpc.notes.key(), orpc.activities.key()]),
    ),
  );

  return (
    <li className="rounded-lg border bg-background">
      <header className="flex items-center gap-2 border-b px-3 py-2 text-xs">
        <MemberAvatar member={author} />
        <span className="font-medium">{memberName(author) || t('someone', 'Someone')}</span>
        <time className="text-muted-foreground" dateTime={new Date(note.createdAt).toISOString()}>
          {format.dateTime(note.createdAt)}
        </time>
        {mine && (
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto size-7"
            aria-label={t('delete-note', 'Delete note')}
            onClick={() =>
              void confirm({
                message: t('delete-note-confirm', 'Delete this note? It cannot be undone.'),
              }).then(() => remove.mutate({ id: note.id }))
            }
          >
            <IconTrash className="size-4" />
          </Button>
        )}
      </header>
      <div className="px-1 pt-2 pb-1 text-sm">
        <Editor
          initialContent={note.content}
          onChange={() => undefined}
          readonly
          variant="default"
          className="h-auto min-h-0"
        />
      </div>
    </li>
  );
};

/** Activities and notes of one record in time order, with the names they mention. */
const useFeedEntries = (contentId: string, teamId: string | undefined) => {
  const notes = useQuery(orpc.notes.list.queryOptions({ input: { contentId } }));

  const activities = useInfiniteQuery(
    orpc.activities.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ contentId, cursor, limit: 100 }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );

  const statuses = useQuery({
    ...orpc.statuses.list.queryOptions({ input: { teamId: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  const teams = useTeamsById();

  useLive([`notes.${contentId}`], [orpc.notes.key(), orpc.activities.key()]);

  const history: Activity[] = (activities.data?.pages.flatMap((page) => page.items) ?? []).filter(
    // Notes show as cards, not as a line.
    (activity) => activity.module !== 'NOTE',
  );

  const members = useMembers([
    ...history.map((activity) => activity.createdBy),
    ...history.flatMap((activity) =>
      activity.module === 'ASSIGNEE' || activity.module === 'LEAD'
        ? [activity.metadata.newValue, activity.metadata.previousValue]
        : [],
    ),
    ...(notes.data ?? []).map((note) => note.createdBy),
  ]);

  const lookups = {
    ...useActivityRecords(history),
    members,
    statuses: new Map((statuses.data ?? []).map((status) => [status.id, status])),
    teams,
  };

  const entries = [
    ...history.map((activity) => ({ kind: 'activity' as const, at: activity.createdAt, activity })),
    ...(notes.data ?? []).map((note) => ({ kind: 'note' as const, at: note.createdAt, note })),
  ].toSorted((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  return { notes, activities, members, lookups, entries };
};

/**
 * The history of a task, project or triage: field changes and notes in time
 * order, with a box for a new note at the end for members who may write one.
 */
export const Feed = ({
  contentType,
  contentId,
  teamId,
  currentUserId,
}: {
  contentType: 'task' | 'project' | 'triage';
  contentId: string;
  /** Status names come from this team. */
  teamId?: string;
  currentUserId?: string;
}) => {
  const { t } = useTranslation('operation');
  const { notes, activities, members, lookups, entries } = useFeedEntries(contentId, teamId);
  const me = useMe();

  const error = notes.error ?? activities.error;

  return (
    <section aria-labelledby="operation-feed" className="flex flex-col gap-3">
      <h2 id="operation-feed" className="text-sm font-semibold">
        {t('activity', 'Activity')}
      </h2>
      {error && <ErrorState error={error} />}
      {(notes.isPending || activities.isPending) && <Skeleton className="h-14" />}
      {activities.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => void activities.fetchNextPage()}
        >
          {t('older-activity', 'Show more')}
        </Button>
      )}
      <ol className="flex flex-col gap-2">
        {entries.map((entry) =>
          entry.kind === 'activity' ? (
            <ActivityLine key={entry.activity.id} activity={entry.activity} lookups={lookups} />
          ) : (
            <NoteCard
              key={entry.note.id}
              note={entry.note}
              author={members.get(entry.note.createdBy)}
              mine={entry.note.createdBy === currentUserId}
            />
          ),
        )}
      </ol>
      {me.can('note.create') && <NoteComposer contentType={contentType} contentId={contentId} />}
    </section>
  );
};
