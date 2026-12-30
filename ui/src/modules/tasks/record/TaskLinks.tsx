import { IconPlus, IconSubtask, IconX } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  cn,
  PanelField,
  PanelSection,
  RecordLink,
  RecordNextStep,
  useFormat,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { Picker } from '~/components/Picker.tsx';
import { taskRef } from '~/lib/format.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import {
  isClosed,
  STATUS_TYPE_COLORS,
  type Task,
  type TaskChanges,
  type TaskRelation,
} from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { TaskPicker } from '@/tasks/TaskPicker.tsx';
import { useTeamsById } from '@/tasks/useTasks.ts';
import { TASK_TYPE } from './taskRecord.ts';

type Props = { task: Task; disabled: boolean };

/** Its parent: picking one makes it a sub-task; it can't be the task itself. */
export const ParentField = ({
  task,
  disabled,
  save,
}: Props & { save: (changes: TaskChanges) => void }) => {
  const { t } = useTranslation('operation');

  return (
    <PanelField label={t('parent-task', 'Parent task')} icon={IconSubtask} empty={!task.parentId}>
      <TaskPicker
        label={t('parent-task', 'Parent task')}
        value={task.parentId}
        exclude={[task.id]}
        none={t('no-parent', 'No parent')}
        disabled={disabled}
        onChange={(parentId) => save({ parentId })}
      />
    </PanelField>
  );
};

type NewType = 'blocks' | 'blocked_by' | 'related' | 'duplicate';

const useRelationWords = () => {
  const { t } = useTranslation('operation');

  return {
    blocks: t('relation-blocks', 'Blocks'),
    blocked_by: t('relation-blocked-by', 'Blocked by'),
    related: t('relation-related', 'Related to'),
    duplicate: t('relation-duplicate', 'Duplicate of'),
    duplicated_by: t('relation-duplicated-by', 'Duplicated by'),
  } satisfies Record<TaskRelation['type'], string>;
};

/** One relation: what it is, the other task (opening on top), and remove. */
const RelationRow = ({
  relation,
  word,
  disabled,
  onRemove,
}: {
  relation: TaskRelation;
  word: string;
  disabled: boolean;
  onRemove: () => void;
}) => {
  const { t } = useTranslation('operation');
  const team = useTeamsById().get(relation.task.teamId);
  const ref = taskRef(team?.key, relation.task.number);
  const closed = isClosed(relation.task.statusType);

  return (
    <li className="flex min-h-9 items-center gap-2">
      <span className="w-24 shrink-0 text-muted-foreground">{word}</span>
      <StatusIcon
        type={relation.task.statusType}
        color={STATUS_TYPE_COLORS[relation.task.statusType]}
        className="size-4 shrink-0"
      />
      <div className="flex min-w-0 flex-1">
        <RecordLink
          record={{ contentType: TASK_TYPE, contentId: relation.task.id }}
          title={relation.task.name}
        >
          <span className={cn('block truncate', closed && 'text-muted-foreground line-through')}>
            <span className="text-muted-foreground tabular-nums">{ref}</span> {relation.task.name}
          </span>
        </RecordLink>
      </div>
      {!disabled && (
        <Button
          variant="ghost"
          size="icon"
          tone="muted"
          aria-label={t('remove-relation', 'Remove {{word}} {{ref}}', { word, ref })}
          onClick={onRemove}
        >
          <IconX />
        </Button>
      )}
    </li>
  );
};

/** Pick how, then which task: Blocks, Blocked by, Related to or Duplicate of. */
const AddRelation = ({
  task,
  relations,
  onAdd,
}: {
  task: Task;
  relations: TaskRelation[];
  onAdd: (type: NewType, relatedId: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const words = useRelationWords();
  const [type, setType] = useState<NewType>('related');
  const types: NewType[] = ['blocks', 'blocked_by', 'related', 'duplicate'];

  return (
    <div className="flex items-center gap-2 pt-1">
      <Picker
        variant="outline"
        className="w-36 shrink-0"
        label={t('relation-type', 'Relation')}
        value={type}
        onChange={(next) => {
          const picked = types.find((candidate) => candidate === next);

          if (picked) setType(picked);
        }}
        options={types.map((value) => ({ value, label: words[value] }))}
      />
      <TaskPicker
        label={t('add-relation', 'Add relation')}
        value={null}
        exclude={[task.id, ...relations.map((relation) => relation.task.id)]}
        display={
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <IconPlus className="size-4" aria-hidden />
            {t('pick-task', 'Pick a task')}
          </span>
        }
        onChange={(relatedId) => relatedId && onAdd(type, relatedId)}
      />
    </div>
  );
};

/** Relations: what blocks it, what it blocks, related tasks and duplicates. */
export const RelationsSection = ({ task, disabled }: Props) => {
  const { t } = useTranslation('operation');
  const words = useRelationWords();
  const query = useQuery(orpc.tasks.relations.queryOptions({ input: { id: task.id } }));
  const relations = query.data ?? [];
  const handlers = useMutationHandlers([orpc.tasks.key()]);
  const relate = useMutation(orpc.tasks.relate.mutationOptions(handlers));
  const unrelate = useMutation(orpc.tasks.unrelate.mutationOptions(handlers));

  return (
    <PanelSection title={t('relations', 'Relations')}>
      {relations.length > 0 && (
        <ul aria-label={t('relations', 'Relations')} className="flex flex-col text-sm">
          {relations.map((relation) => (
            <RelationRow
              key={relation.id}
              relation={relation}
              word={words[relation.type]}
              disabled={disabled}
              onRemove={() => unrelate.mutate({ id: task.id, relationId: relation.id })}
            />
          ))}
        </ul>
      )}
      {!disabled && (
        <AddRelation
          task={task}
          relations={relations}
          onAdd={(type, relatedId) => relate.mutate({ id: task.id, relatedId, type })}
        />
      )}
      {disabled && relations.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('no-relations', 'No relations')}</p>
      )}
    </PanelSection>
  );
};

/** Above an archived task's fields: when, and Restore. */
export const ArchivedNote = ({ task, disabled }: Props) => {
  const { t } = useTranslation('operation');
  const format = useFormat();

  const restore = useMutation(
    orpc.tasks.restore.mutationOptions(useMutationHandlers([orpc.tasks.key()])),
  );

  if (!task.archivedAt) return null;

  return (
    <RecordNextStep
      text={t('archived-on', 'Archived on {{date}}', {
        date: format.date(task.archivedAt, 'MMM d, yyyy'),
      })}
    >
      {!disabled && (
        <Button
          variant="outline"
          size="lg"
          disabled={restore.isPending}
          onClick={() => restore.mutate({ ids: [task.id] })}
        >
          {t('restore', 'Restore')}
        </Button>
      )}
    </RecordNextStep>
  );
};
