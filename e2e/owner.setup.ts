import { coreClient, OWNER_STATE, pluginClient, test as setup } from './fixtures.ts';
import { OWNER, TEAM } from './owner.ts';

// First-run setup on the fresh database, through the endpoint core's setup screen calls.
setup('the owner creates the organisation and a team', async ({ request, baseURL, pluginURL }) => {
  const api = coreClient(request, baseURL);

  const { required } = await api.auth.setupStatus();

  // A rerun on the same database signs in as the owner it made before.
  if (required) await api.auth.setup(OWNER);
  else await api.auth.signIn({ email: OWNER.email, password: OWNER.password });

  await api.auth.onboarded({ language: 'en' });
  await request.storageState({ path: OWNER_STATE });

  // The team every spec works in, once.
  const operation = await pluginClient(request, baseURL, pluginURL);
  const teams = await operation.teams.list({ mine: true });

  if (!teams.some((team) => team.name === TEAM.name)) await operation.teams.create(TEAM);
});
