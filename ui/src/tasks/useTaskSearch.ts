import { isRule, listFilterQuery, type TConditionRule } from 'erxes-ui';
import { useQueryState, useQueryStates } from 'nuqs';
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

const ASSIGNEE = 'subject.assigneeId';

const OneMember = z
  .union([z.string(), z.tuple([z.string()])])
  .transform((value) => [value].flat()[0]);

/** The assignee a rule picks alone: one member, or the unassigned. */
const assigneeOf = (rule: TConditionRule) => {
  if (rule.path !== ASSIGNEE) return undefined;

  if (rule.op === 'not_exists') return UNASSIGNED;

  return rule.op === 'in' || rule.op === 'eq' ? OneMember.safeParse(rule.value).data : undefined;
};

/**
 * One assignee picked in the filter bar, as a chip the member can clear there too: a cycle's
 * report narrows the cycle's tasks to one member's work this way. It reads and writes
 * `advanced` with the bar's own parser, so both hold the same group.
 */
export const useAssigneeFocus = () => {
  const [group, setGroup] = useQueryState(
    'advanced',
    listFilterQuery.advanced.withOptions({ history: 'push' }),
  );

  const rules = group?.rules ?? [];
  const picked = rules.flatMap((rule) => (isRule(rule) ? (assigneeOf(rule) ?? []) : []));
  const focus = picked.length === 1 ? picked[0] : undefined;

  const setFocus = (assignee: string | null) => {
    const rest = rules.filter((rule) => !isRule(rule) || rule.path !== ASSIGNEE);

    const added: TConditionRule[] = assignee
      ? [
          assignee === UNASSIGNED
            ? { path: ASSIGNEE, op: 'not_exists' }
            : { path: ASSIGNEE, op: 'in', value: [assignee] },
        ]
      : [];

    // Any of several rules stays a group of its own, which the assignee narrows.
    const kept =
      group?.match === 'any' && rest.length > 1 ? [{ match: 'any' as const, rules: rest }] : rest;

    const next = [...kept, ...added];

    void setGroup(next.length ? { match: 'all', rules: next } : null);
  };

  return [focus, setFocus] as const;
};
