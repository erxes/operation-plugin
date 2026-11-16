/** Absolute paths: core-ui mounts the plugin at `/operation/*`. */
export const paths = {
  myTasks: '/operation/tasks',
  task: (id: string) => `/operation/tasks/${id}`,
  projects: '/operation/projects',
  project: (id: string, tab: 'overview' | 'tasks' = 'overview') =>
    `/operation/projects/${id}/${tab}`,
  teamTasks: (teamId: string) => `/operation/team/${teamId}/tasks`,
  teamTriage: (teamId: string) => `/operation/team/${teamId}/triage`,
  teamCycles: (teamId: string) => `/operation/team/${teamId}/cycles`,
  cycle: (id: string) => `/operation/cycles/${id}`,
  triage: (id: string) => `/operation/triage/${id}`,
  teamProjects: (teamId: string) => `/operation/team/${teamId}/projects`,
  settings: '/operation/settings',
  settingsTeams: '/operation/settings/teams',
  settingsTeam: (id: string) => `/operation/settings/teams/${id}`,
  settingsTags: '/operation/settings/tags',
  settingsGeneral: '/operation/settings/general',
};
