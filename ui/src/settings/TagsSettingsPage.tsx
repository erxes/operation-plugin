import { IconTag, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, ColorPicker, Input, PageContainer, PageHeader, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageTitle } from '../components/PageTitle.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Tag } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

const COLORS: Record<string, string> = {
  gray: '#6B7280',
  blue: '#2563EB',
  violet: '#7C3AED',
  amber: '#D97706',
  green: '#16A34A',
  red: '#DC2626',
  pink: '#DB2777',
  teal: '#0D9488',
};

const TagRow = ({ tag, canManage }: { tag: Tag; canManage: boolean }) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const [name, setName] = useState(tag.name);
  const keys = [orpc.tags.key()];
  const update = useMutation(orpc.tags.update.mutationOptions(useMutationHandlers(keys)));

  const remove = useMutation(
    orpc.tags.remove.mutationOptions(
      useMutationHandlers([...keys, orpc.tasks.key(), orpc.projects.key()]),
    ),
  );

  return (
    <li className="flex items-center gap-2 px-3 py-1.5">
      <ColorPicker
        aria-label={t('tag-color', 'Colour of {{name}}', { name: tag.name })}
        colors={COLORS}
        value={tag.color}
        disabled={!canManage}
        onValueChange={(color) => update.mutate({ id: tag.id, color })}
        className="size-7"
      />
      <Input
        aria-label={t('tag-name', 'Tag name')}
        className="h-8 flex-1"
        maxLength={100}
        disabled={!canManage}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (!name.trim()) setName(tag.name);
          else if (name.trim() !== tag.name) update.mutate({ id: tag.id, name: name.trim() });
        }}
      />
      {canManage && (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t('delete-tag', 'Delete {{name}}', { name: tag.name })}
          onClick={() =>
            void confirm({
              message: t(
                'delete-tag-confirm',
                'Delete {{name}}? It comes off every task and project.',
                {
                  name: tag.name,
                },
              ),
            }).then(() => remove.mutate({ id: tag.id }))
          }
        >
          <IconTrash className="size-4" />
        </Button>
      )}
    </li>
  );
};

/** Operation's own tags, for tasks, projects and triage. */
export const TagsSettingsPage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const tags = useQuery(orpc.tags.list.queryOptions({ input: {} }));
  const [name, setName] = useState('');

  const create = useMutation(
    orpc.tags.create.mutationOptions(useMutationHandlers([orpc.tags.key()], () => setName(''))),
  );

  const canManage = me.can('tag.manage');

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <PageTitle
            items={[{ label: t('tags', 'Tags'), to: paths.settingsTags, icon: IconTag }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
          {canManage && (
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();

                if (name.trim()) create.mutate({ name: name.trim() });
              }}
            >
              <Input
                aria-label={t('new-tag', 'New tag')}
                placeholder={t('new-tag', 'New tag')}
                className="h-8 flex-1"
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <Button type="submit" size="sm" disabled={!name.trim() || create.isPending}>
                {t('add-tag', 'Add tag')}
              </Button>
            </form>
          )}
          {tags.error ? (
            <ErrorState error={tags.error} retry={() => void tags.refetch()} />
          ) : !tags.data ? (
            <Loading />
          ) : tags.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('no-tags', 'No tags yet. Tags label tasks and projects across teams.')}
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {tags.data.map((tag) => (
                <TagRow key={tag.id} tag={tag} canManage={canManage} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </PageContainer>
  );
};
