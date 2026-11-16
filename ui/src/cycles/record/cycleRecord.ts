import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { paths } from '../../layout/paths.ts';
import { useLive } from '../../lib/live.ts';
import { useMutationHandlers } from '../../lib/mutations.ts';
import type { Cycle, CycleChanges } from '../../lib/types.ts';
import { orpc, PLUGIN } from '../../orpc.ts';
import { cycleName } from '../CycleState.tsx';

/** A cycle in core's side panel: `useOpenRecord().open({ contentType: CYCLE_TYPE, contentId })`. */
export const CYCLE_TYPE = `${PLUGIN}:cycle`;

/** The cycle's timeline in core: the manifest's `timelines` type, for the Activity tab. */
export const CYCLE_TIMELINE = `${PLUGIN}.cycle`;

/** The cycle on its own page, where its panel's expand button leads. */
export const cyclePath = paths.cycle;

/** The cycle a panel shows; its slots and tabs share this query, kept live. */
export const useCycle = (id: string) => {
  const cycle = useQuery(orpc.cycles.get.queryOptions({ input: { id } }));

  useLive(['cycles', 'tasks'], [orpc.cycles.key()]);

  return cycle;
};

/** "Cycle 4" when the cycle has no name of its own. */
export const useCycleName = () => {
  const { t } = useTranslation('operation');

  return (cycle: Pick<Cycle, 'name' | 'number'>) =>
    cycleName(cycle, t('cycle-number', 'Cycle {{number}}', { number: cycle.number }));
};

/** Saves a change to a cycle, refreshing the lists it shows in. */
export const useCycleSave = (id: string) => {
  const update = useMutation(
    orpc.cycles.update.mutationOptions(useMutationHandlers([orpc.cycles.key()])),
  );

  return {
    update,
    save: (changes: CycleChanges) => update.mutate({ id, ...changes }),
  };
};
