import {
  copyBoards,
  copyCards,
  copyListedMembers,
  copyPipelines,
  copyStages,
  copyTags,
} from './card-steps.ts';
import {
  copyCycles,
  copyMilestones,
  copyProjects,
  copyStatuses,
  copyTasks,
  copyTeamMembers,
  copyTeams,
  copyTemplates,
  copyTriages,
  type Run,
} from './steps.ts';

// What scripts/import-mongo.ts copies, in reference order, and what it leaves out and why.
// `--only <step>` runs one step by these names.

export const STEPS: Record<string, (run: Run) => Promise<void>> = {
  /** `tags` of Operation's types and the 1.x pipeline labels → operation_tags. */
  tags: copyTags,
  operation_teams: copyTeams,
  /** 1.x pipelines → teams. */
  pipelines: copyPipelines,
  operation_team_members: copyTeamMembers,
  /** Members listed on 3.x teams and on 1.x pipelines. */
  members: copyListedMembers,
  operation_statuses: copyStatuses,
  /** 1.x stages → their pipeline's statuses, plus a done and an archived status where cards need one. */
  stages: copyStages,
  operation_projects: copyProjects,
  /** 1.x boards → projects over their pipelines' teams. */
  boards: copyBoards,
  operation_milestones: copyMilestones,
  operation_cycles: copyCycles,
  operation_tasks: copyTasks,
  /** 1.x cards → tasks, with their checklists, attachments and linked customers and companies. */
  tasks: copyCards,
  operation_triages: copyTriages,
  operation_templates: copyTemplates,
};

/** Source collections with no rows to copy here, and why. */
export const LEFT_OUT: {
  db: 'erxes' | 'erxes_office';
  collection: string;
  target: string | null;
  reason: string;
}[] = [
  {
    db: 'erxes',
    collection: 'operation_notes',
    target: 'core_notes',
    reason: "core: core's importer copies notes onto the task's timeline",
  },
  {
    db: 'erxes',
    collection: 'operation_activities',
    target: 'core_activities',
    reason: "core: core's importer copies activity onto the task's timeline",
  },
  {
    db: 'erxes',
    collection: 'operation_github_connections',
    target: null,
    reason:
      'Operation has no GitHub sync; a connection is an app installation, set up again. Task links to issues are kept in the description',
  },
  {
    db: 'erxes',
    collection: 'operation_github_configs',
    target: null,
    reason: 'Operation has no GitHub sync: which repo a team synced to has no setting',
  },
  {
    db: 'erxes',
    collection: 'operation_github_milestone_mappings',
    target: null,
    reason: 'Operation has no GitHub sync: milestone ↔ GitHub milestone pairs have no place',
  },
  { db: 'erxes', collection: 'operations', target: null, reason: 'empty' },
  { db: 'erxes', collection: 'tasks_pipeline_templates', target: null, reason: 'empty' },
  {
    db: 'erxes',
    collection: 'pipeline_templates',
    target: null,
    reason: 'growth hack stage templates only: none are task pipelines',
  },
  {
    db: 'erxes_office',
    collection: 'pipeline_templates',
    target: null,
    reason: 'growth hack stage templates only: none are task pipelines',
  },
];
