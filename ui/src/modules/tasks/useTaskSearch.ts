import { useQueryStates } from 'nuqs';
import { z } from 'zod';
import { fits } from '~/lib/query.ts';

// The list's order and "My tasks" scope live in the address beside the filter bar's own
// keys (erxes-ui's `ListFilter`), so a link reproduces the view and back undoes a change.

const PARSERS = {
  sort: fits(z.enum(['status', 'updated', 'created'])),
  /** On "My tasks": the ones assigned to me, or the ones I created. */
  who: fits(z.enum(['assigned', 'created'])),
  /** Archived tasks instead of the rest. */
  archived: fits(z.enum(['yes'])),
};

/** Each key's value, or null when the address hasn't one. */
export const useTaskSearch = () => useQueryStates(PARSERS, { history: 'push' });
