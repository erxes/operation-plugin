/** The synthetic owner of a fresh database, created by the e2e setup project. */
export const OWNER = {
  organizationName: 'E2E Operation',
  firstName: 'Olivia',
  lastName: 'Owner',
  email: 'owner@e2e.test',
  password: 'E2e-owner-pass-1',
};

/** The owner's team, with triage and cycles on, so every team page shows in the sidebar. */
export const TEAM = {
  name: 'Platform',
  triageEnabled: true,
  cycleEnabled: true,
};
