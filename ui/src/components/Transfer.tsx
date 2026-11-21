import { orpc as core } from '@erxes/core-contract/client';
import { IconDownload, IconFileImport } from '@tabler/icons-react';
import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, toast, useConfirm } from 'erxes-ui';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { chunks } from '~/lib/chunks.ts';
import { download, inBatches, toCsv } from '~/lib/csv.ts';
import { type Member, memberName } from '~/lib/members.ts';

type Problem = { line: number; message: string };

/** Every active team member, a page of 100 at a time. */
const activeMembers = async (cursor?: string): Promise<Member[]> => {
  const { data, pageInfo } = await core.users.list.call({ isActive: true, limit: 100, cursor });

  return pageInfo.hasNextPage && pageInfo.endCursor
    ? [...data, ...(await activeMembers(pageInfo.endCursor))]
    : data;
};

/** Active team members by lower-case email and name, for a file's people columns. */
export const membersByEmailAndName = async () => {
  const members = await activeMembers();

  return new Map(
    members.flatMap((member) => [
      ...(member.email ? [[member.email.toLowerCase(), member.id] as const] : []),
      ...(memberName(member) ? [[memberName(member).toLowerCase(), member.id] as const] : []),
    ]),
  );
};

/** Team members' emails by id, for an export's people columns. */
export const memberEmails = async (ids: (string | null)[]) => {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];

  const pages = await Promise.all(
    chunks(wanted, 100).map((page) => core.users.list.call({ ids: page.join(','), limit: 100 })),
  );

  return new Map(pages.flatMap((page) => page.data).map((member) => [member.id, member.email]));
};

/** "Export": `rows` as a CSV file named `name`. */
export const ExportButton = ({
  name,
  rows,
}: {
  name: string;
  rows: () => Promise<Record<string, string | number>[]>;
}) => {
  const { t } = useTranslation('operation');

  const run = useMutation({
    mutationFn: async () => {
      const lines = await rows();

      download(`${name}.csv`, toCsv(lines));

      return lines.length;
    },
    onSuccess: (count) => toast({ title: t('exported', '{{count}} rows exported', { count }) }),
    onError: (error) =>
      toast({
        variant: 'destructive',
        title: t('export-failed', 'Could not export'),
        description: error.message,
      }),
  });

  return (
    <Button variant="outline" disabled={run.isPending} onClick={() => run.mutate()}>
      <IconDownload />
      {t('export', 'Export')}
    </Button>
  );
};

/** Sends the rows 100 at a time, then reports; the rows that fail come back as a file. */
const useImport = <T extends { line: number }>({
  name,
  send,
  invalidate,
  clear,
}: {
  name: string;
  send: (rows: T[]) => Promise<{ created: number; errors: Problem[] }>;
  invalidate: QueryKey;
  clear: () => void;
}) => {
  const { t } = useTranslation('operation');
  const client = useQueryClient();

  return useMutation({
    mutationFn: async ({ rows, skipped }: { rows: T[]; skipped: Problem[] }) => {
      const result = await inBatches(chunks(rows, 100), send);

      return { ...result, errors: [...skipped, ...result.errors] };
    },
    onSuccess: async ({ created, errors }) => {
      await client.invalidateQueries({ queryKey: invalidate });
      toast({
        variant: errors.length ? 'destructive' : 'default',
        title: t('imported', '{{count}} rows imported', { count: created }),
        description: errors.length
          ? t('import-errors', '{{count}} rows were not: see the downloaded file', {
              count: errors.length,
            })
          : undefined,
      });

      if (errors.length) {
        download(
          `${name} - not imported.csv`,
          toCsv(
            errors
              .toSorted((a, b) => a.line - b.line)
              .map((error) => ({ Line: error.line, Problem: error.message })),
          ),
        );
      }
    },
    onError: (error) =>
      toast({
        variant: 'destructive',
        title: t('import-failed', 'Could not import'),
        description: error.message,
      }),
    onSettled: clear,
  });
};

/**
 * "Import": reads a CSV file into rows (`read`; ones it can't use come back as `skipped`),
 * asks, then sends them (`useImport`).
 */
export const ImportButton = <T extends { line: number }>({
  name,
  read,
  send,
  invalidate,
}: {
  name: string;
  read: (text: string) => Promise<{ rows: T[]; skipped: Problem[] }>;
  send: (rows: T[]) => Promise<{ created: number; errors: Problem[] }>;
  invalidate: QueryKey;
}) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const input = useRef<HTMLInputElement>(null);

  const clear = () => {
    if (input.current) input.current.value = '';
  };

  const run = useImport({ name, send, invalidate, clear });

  const fail = (error: unknown) =>
    toast({
      variant: 'destructive',
      title: t('import-failed', 'Could not import'),
      description: error instanceof Error ? error.message : undefined,
    });

  /** Reads the file, then asks before importing (a cancelled dialog leaves it there). */
  const pick = async (file: File) => {
    const parsed = await read(await file.text());

    clear();

    if (!parsed.rows.length) {
      toast({
        variant: 'destructive',
        title: t('nothing-to-import', 'Nothing to import'),
        description: t('import-needs-name', 'The file needs a header row with a Name column.'),
      });

      return;
    }

    void confirm({
      message: t('confirm-import', 'Import {{count}} rows into {{name}}?', {
        count: parsed.rows.length,
        name,
      }),
    }).then(() => run.mutate(parsed));
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        aria-label={t('import', 'Import')}
        onChange={(event) => {
          const file = event.target.files?.[0];

          if (file) pick(file).catch(fail);
        }}
      />
      <Button variant="outline" disabled={run.isPending} onClick={() => input.current?.click()}>
        <IconFileImport />
        {t('import', 'Import')}
      </Button>
    </>
  );
};
