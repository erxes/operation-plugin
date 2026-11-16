import type { ConditionGroup, ConditionRule } from '@erxes/core-contract';
import type { SQL } from 'drizzle-orm';
import { projects } from '#/db/schema.ts';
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

/** One rule on a field the projects list's bar offers (`ui/src/projects/useProjectFields.ts`). */
const ruleSql = (rule: ConditionRule, userId: string): SQL | undefined => {
  const member = membersOf(userId);

  switch (rule.path) {
    case 'subject.name':
      return text(projects.name, rule);
    case 'subject.status':
      return pick(projects.status, rule, () => wholesOf(rule));
    case 'subject.priority':
      return pick(projects.priority, rule, () => wholesOf(rule));
    case 'subject.leadId':
      return pick(projects.leadId, rule, member(rule));
    case 'subject.memberIds':
      return tagged(projects.memberIds, rule, member(rule));
    case 'subject.teamIds':
      return tagged(projects.teamIds, rule);
    case 'subject.tagIds':
      return tagged(projects.tagIds, rule);
    case 'subject.startDate':
      return date(projects.startDate, rule, true);
    case 'subject.targetDate':
      return date(projects.targetDate, rule, true);
    case 'subject.createdAt':
      return date(projects.createdAt, rule, false);
    case 'subject.updatedAt':
      return date(projects.updatedAt, rule, false);
    default:
      return refuse(rule);
  }
};

/** The projects list bar's rules as SQL; `me` in a member rule is `userId`. */
export const projectFilterSql = (group: ConditionGroup, userId: string) =>
  groupSql(group, (rule) => ruleSql(rule, userId));
