import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Activity } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

const idsFor = (history: Activity[], module: string) => [
  ...new Set(
    history.flatMap((activity) =>
      activity.module === module
        ? [activity.metadata.newValue, activity.metadata.previousValue].filter(
            (value): value is string => Boolean(value),
          )
        : [],
    ),
  ),
];

export const useActivityRecords = (history: Activity[]) => {
  const { t } = useTranslation('operation');

  const projects = useQueries({
    queries: idsFor(history, 'PROJECT').map((id) =>
      orpc.projects.get.queryOptions({ input: { id } }),
    ),
  });

  const cycles = useQueries({
    queries: idsFor(history, 'CYCLE').map((id) => orpc.cycles.get.queryOptions({ input: { id } })),
  });

  return {
    projects: new Map(projects.flatMap(({ data }) => (data ? [[data.id, data.name]] : []))),
    cycles: new Map(
      cycles.flatMap(({ data }) =>
        data
          ? [[data.id, data.name || t('cycle-number', 'Cycle {{number}}', { number: data.number })]]
          : [],
      ),
    ),
  };
};
