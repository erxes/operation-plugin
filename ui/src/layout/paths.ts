/** Absolute paths: core-ui mounts the plugin at `/operation/*`. */
export const paths = {
  inbox: '/operation/inbox',
  myTasks: '/operation/tasks',
  task: (id: string) => `/operation/tasks/${id}`,
  projects: '/operation/projects',
  project: (id: string) => `/operation/projects/${id}`,
  initiatives: '/operation/initiatives',
  timesheet: '/operation/timesheet',
  insights: '/operation/insights',
  initiative: (id: string) => `/operation/initiatives/${id}`,
  teamTasks: (teamId: string) => `/operation/team/${teamId}/tasks`,
  teamTriage: (teamId: string) => `/operation/team/${teamId}/triage`,
  teamCycles: (teamId: string) => `/operation/team/${teamId}/cycles`,
  cycle: (id: string) => `/operation/cycles/${id}`,
  teamProjects: (teamId: string) => `/operation/team/${teamId}/projects`,
  settings: '/operation/settings',
  settingsTeams: '/operation/settings/teams',
  settingsTeam: (id: string) => `/operation/settings/teams/${id}`,
  settingsNewTeam: '/operation/settings/teams/new',
  settingsTemplates: (teamId: string) => `/operation/settings/teams/${teamId}/templates`,
  /** A template's own page; `new` starts one. */
  settingsTemplate: (teamId: string, id: string) =>
    `/operation/settings/teams/${teamId}/templates/${id}`,
  settingsTags: '/operation/settings/tags',
  settingsGeneral: '/operation/settings/general',
  settingsGitHub: '/operation/settings/github',
  settingsReceipts: '/operation/settings/receipts',
};
