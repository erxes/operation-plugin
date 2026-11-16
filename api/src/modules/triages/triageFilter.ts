import type { ConditionGroup, ConditionRule } from '@erxes/core-contract';
import type { SQL } from 'drizzle-orm';
import { triages } from '#/db/schema.ts';
import {
  date,
  groupSql,
  membersOf,
  pick,
  refuse,
  tagged,
  text,
  wholesOf,
} from '#/modules/filterRules.ts';

/** One rule on a field the triage list's bar offers (`ui/src/triages/useTriageFields.ts`). */
const ruleSql = (rule: ConditionRule, userId: string): SQL | undefined => {
  switch (rule.path) {
    case 'subject.name':
      return text(triages.name, rule);
    case 'subject.priority':
      return pick(triages.priority, rule, () => wholesOf(rule));
    case 'subject.createdBy':
      return pick(triages.createdBy, rule, membersOf(userId)(rule));
    case 'subject.tagIds':
      return tagged(triages.tagIds, rule);
    case 'subject.createdAt':
      return date(triages.createdAt, rule, false);
    case 'subject.updatedAt':
      return date(triages.updatedAt, rule, false);
    default:
      return refuse(rule);
  }
};

/** The triage list bar's rules as SQL; `me` in a member rule is `userId`. */
export const triageFilterSql = (group: ConditionGroup, userId: string) =>
  groupSql(group, (rule) => ruleSql(rule, userId));
