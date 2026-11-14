// Maintained against api/src/db/schema.ts for scripts/import-mongo.ts, in FK order.
// table() adds operation_; schema.ts declares org_id, which the importer supplies.
// Tags and timezone came from core's tags/configs, not operation collections: migrate
// those separately (including label/tag definitions). There is no action_runs source.
// GitHub collections are not ported. checklist.ts must not overwrite this map.
import { mergeTaskTags, noteContentType } from './import-transforms.ts';
import type { Db } from 'mongodb';

export type ImportEntry = {
  collection: string;
  table: string;
  columns: Record<string, string>;
  conflictColumns?: string[];
  transform?: (
    document: Record<string, unknown>,
    source: Db,
  ) => Record<string, unknown> | Promise<Record<string, unknown>>;
};

export const IMPORT_MAP: ImportEntry[] = [
  {
    // memberIds is superseded by operation_team_members; reconcile stale membership arrays before import.
    collection: 'operation_teams',
    table: 'operation_teams',
    columns: {
      _id: 'id',
      icon: 'icon',
      name: 'name',
      description: 'description',
      estimateType: 'estimate_type',
      cycleEnabled: 'cycle_enabled',
      triageEnabled: 'triage_enabled',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  {
    // Mongo _id and role have no column; membership uses (team_id, member_id). created_at defaults now.
    collection: 'operation_team_members',
    table: 'operation_team_members',
    conflictColumns: ['team_id', 'member_id'],
    columns: {
      memberId: 'member_id',
      teamId: 'team_id',
    },
  },
  {
    collection: 'operation_statuses',
    table: 'operation_statuses',
    columns: {
      _id: 'id',
      name: 'name',
      description: 'description',
      color: 'color',
      type: 'type',
      teamId: 'team_id',
      order: 'order',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  {
    collection: 'operation_projects',
    table: 'operation_projects',
    columns: {
      _id: 'id',
      name: 'name',
      description: 'description',
      status: 'status',
      priority: 'priority',
      icon: 'icon',
      teamIds: 'team_ids',
      tagIds: 'tag_ids',
      customerId: 'customer_id',
      companyId: 'company_id',
      startDate: 'start_date',
      targetDate: 'target_date',
      leadId: 'lead_id',
      memberIds: 'member_ids',
      createdBy: 'created_by',
      convertedFromId: 'converted_from_id',
      propertiesData: 'properties_data',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  {
    collection: 'operation_milestones',
    table: 'operation_milestones',
    columns: {
      _id: 'id',
      name: 'name',
      description: 'description',
      targetDate: 'target_date',
      projectId: 'project_id',
      createdBy: 'created_by',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  {
    // donePercent is computed. Old statistics.chartData must be renamed to chart before import.
    collection: 'operation_cycles',
    table: 'operation_cycles',
    columns: {
      _id: 'id',
      name: 'name',
      description: 'description',
      startDate: 'start_date',
      endDate: 'end_date',
      teamId: 'team_id',
      isCompleted: 'is_completed',
      isActive: 'is_active',
      statistics: 'statistics',
      unFinishedTasks: 'unfinished_task_ids',
      number: 'number',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  {
    // labelIds merges into tagIds. GitHub fields and segmentIds have no column.
    collection: 'operation_tasks',
    table: 'operation_tasks',
    transform: mergeTaskTags,
    columns: {
      _id: 'id',
      name: 'name',
      description: 'description',
      status: 'status_id',
      teamId: 'team_id',
      priority: 'priority',
      tagIds: 'tag_ids',
      customerId: 'customer_id',
      companyId: 'company_id',
      assigneeId: 'assignee_id',
      createdBy: 'created_by',
      startDate: 'start_date',
      targetDate: 'target_date',
      cycleId: 'cycle_id',
      projectId: 'project_id',
      milestoneId: 'milestone_id',
      estimatePoint: 'estimate_point',
      statusChangedDate: 'status_changed_at',
      number: 'number',
      statusType: 'status_type',
      propertiesData: 'properties_data',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  {
    // type and GitHub fields have no column; the singular Mongo collection targets triages.
    collection: 'operation_triage',
    table: 'operation_triages',
    columns: {
      _id: 'id',
      name: 'name',
      description: 'description',
      teamId: 'team_id',
      createdBy: 'created_by',
      number: 'number',
      priority: 'priority',
      status: 'status',
      customerId: 'customer_id',
      companyId: 'company_id',
      tagIds: 'tag_ids',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  {
    // statusId has no column. contentType is inferred from the referenced Mongo parent; orphans fail.
    collection: 'operation_notes',
    table: 'operation_notes',
    transform: noteContentType,
    columns: {
      _id: 'id',
      content: 'content',
      contentId: 'content_id',
      createdBy: 'created_by',
      mentions: 'mentions',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      contentType: 'content_type',
    },
  },
  {
    collection: 'operation_activities',
    table: 'operation_activities',
    columns: {
      _id: 'id',
      action: 'action',
      contentId: 'content_id',
      module: 'module',
      metadata: 'metadata',
      createdBy: 'created_by',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  {
    // defaults is copied as JSON; rewrite nested status/statusChangedDate/labelIds to the new task keys before import.
    collection: 'operation_templates',
    table: 'operation_templates',
    columns: {
      _id: 'id',
      name: 'name',
      defaults: 'defaults',
      teamId: 'team_id',
      createdBy: 'created_by',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
];
