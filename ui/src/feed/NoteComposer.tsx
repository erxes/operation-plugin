import { useMutation } from '@tanstack/react-query';
import { Button, Editor } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { useMutationHandlers } from '../lib/mutations.ts';
import { orpc } from '../orpc.ts';

/** A BlockNote document with no text in it. */
const isBlank = (content: string) => {
  try {
    return !JSON.stringify(JSON.parse(content)).match(/"text":"[^"\s]/);
  } catch {
    return !content.trim();
  }
};

/** BlockNote `mention` inline content; `_id` is the member's id. */
const mention = z.object({ type: z.literal('mention'), props: z.object({ _id: z.string() }) });

/** Members @-mentioned in a note (BlockNote `mention` inline content). */
const mentionsOf = (content: string) => {
  const ids = new Set<string>();

  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
    } else if (node && typeof node === 'object') {
      const parsed = mention.safeParse(node);

      if (parsed.success) {
        const { _id: id } = parsed.data.props;

        ids.add(id);
      }

      for (const value of Object.values(node)) walk(value);
    }
  };

  try {
    walk(JSON.parse(content));
  } catch {
    // Not a BlockNote document: no mentions.
  }

  return [...ids];
};

/** The box for a new note at the end of a feed; it empties once the note is saved. */
export const NoteComposer = ({
  contentType,
  contentId,
}: {
  contentType: 'task' | 'project' | 'triage';
  contentId: string;
}) => {
  const { t } = useTranslation('operation');
  const [draft, setDraft] = useState('');
  const [composerKey, setComposerKey] = useState(0);

  const create = useMutation(
    orpc.notes.create.mutationOptions(
      useMutationHandlers([orpc.notes.key(), orpc.activities.key()], () => {
        setDraft('');
        setComposerKey((key) => key + 1);
      }),
    ),
  );

  return (
    <form
      className="rounded-lg border bg-background"
      onSubmit={(event) => {
        event.preventDefault();

        if (!isBlank(draft))
          create.mutate({ contentType, contentId, content: draft, mentions: mentionsOf(draft) });
      }}
    >
      <label className="sr-only" htmlFor="operation-note">
        {t('leave-note', 'Leave a note')}
      </label>
      <div id="operation-note" className="min-h-20 px-1 pt-2 pb-1 text-sm">
        <Editor
          key={composerKey}
          onChange={setDraft}
          scope={`operation-note-${contentId}`}
          variant="default"
          className="h-auto min-h-20"
        />
      </div>
      <div className="flex justify-end border-t px-2 py-2">
        <Button type="submit" size="sm" disabled={isBlank(draft) || create.isPending}>
          {t('comment', 'Comment')}
        </Button>
      </div>
    </form>
  );
};
