import { parseAsString, useQueryState, useQueryStates } from 'nuqs';
import { z } from 'zod';
import { fits } from '../lib/query.ts';

// The list's order and "My tasks" scope live in the address beside the filter bar's own
// keys (erxes-ui's `ListFilter`), so a link reproduces the view and back undoes a change.

const PARSERS = {
  sort: fits(z.enum(['status', 'updated', 'created'])),
  /** On "My tasks": the ones assigned to me, or the ones I created. */
  who: fits(z.enum(['assigned', 'created'])),
};

/** Each key's value, or null when the address hasn't one. */
export const useTaskSearch = () => useQueryStates(PARSERS, { history: 'push' });

/** A member id, or `none` for the unassigned tasks. */
export const UNASSIGNED = 'none';

const Rule = z.looseObject({ path: z.string(), op: z.string(), value: z.unknown() });

/** The bar's filter (`advanced` in the address): core's condition group. */
const Group = z.object({
  match: z.enum(['all', 'any']),
  rules: z.array(z.union([Rule, z.looseObject({ rules: z.array(z.unknown()) })])),
});

const read = (text: string | null) => {
  try {
    return Group.safeParse(JSON.parse(text ?? '')).data;
  } catch {
    return undefined;
  }
};

const ASSIGNEE = 'subject.assigneeId';

const OneMember = z
  .union([z.string(), z.tuple([z.string()])])
  .transform((value) => [value].flat()[0]);

/** The assignee a rule picks alone: one member, or the unassigned. */
const assigneeOf = (rule: unknown) => {
  const parsed = Rule.safeParse(rule).data;

  if (parsed?.path !== ASSIGNEE) return undefined;

  if (parsed.op === 'not_exists') return UNASSIGNED;

  return parsed.op === 'in' || parsed.op === 'eq'
    ? OneMember.safeParse(parsed.value).data
    : undefined;
};

/**
 * One assignee picked in the filter bar, as a chip the member can clear there too: a cycle's
 * report narrows the cycle's tasks to one member's work this way.
 */
export const useAssigneeFocus = () => {
  const [advanced, setAdvanced] = useQueryState(
    'advanced',
    parseAsString.withOptions({ history: 'push' }),
  );

  const group = read(advanced);
  const rules = group?.rules ?? [];
  const picked = rules.flatMap((rule) => assigneeOf(rule) ?? []);
  const focus = picked.length === 1 ? picked[0] : undefined;

  const setFocus = (assignee: string | null) => {
    const rest = rules.filter((rule) => Rule.safeParse(rule).data?.path !== ASSIGNEE);

    const added = assignee
      ? [
          assignee === UNASSIGNED
            ? { path: ASSIGNEE, op: 'not_exists' }
            : { path: ASSIGNEE, op: 'in', value: [assignee] },
        ]
      : [];

    // Any of several rules stays a group of its own, which the assignee narrows.
    const kept = group?.match === 'any' && rest.length > 1 ? [{ match: 'any', rules: rest }] : rest;
    const next = [...kept, ...added];

    void setAdvanced(next.length ? JSON.stringify({ match: 'all', rules: next }) : null);
  };

  return [focus, setFocus] as const;
};
