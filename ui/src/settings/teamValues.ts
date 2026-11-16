import { ESTIMATE_TYPES, type Team } from '../lib/types.ts';

/** A team's own settings, as its form holds them. */
export type TeamValues = Pick<
  Team,
  'icon' | 'name' | 'description' | 'estimateType' | 'cycleEnabled' | 'triageEnabled'
>;

/** What a new team starts with, as the API would set it. */
export const newTeamValues: TeamValues = {
  icon: 'IconUsersGroup',
  name: '',
  description: '',
  estimateType: ESTIMATE_TYPES.notInUse,
  cycleEnabled: false,
  triageEnabled: false,
};

export const teamValuesOf = (team: Team): TeamValues => ({
  icon: team.icon,
  name: team.name,
  description: team.description,
  estimateType: team.estimateType,
  cycleEnabled: team.cycleEnabled,
  triageEnabled: team.triageEnabled,
});

/** The values as the API takes them: name and description trimmed. */
export const teamInputOf = (values: TeamValues): TeamValues => ({
  ...values,
  name: values.name.trim(),
  description: values.description.trim(),
});
