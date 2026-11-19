import { linkProcedures } from './links.ts';
import { settingsProcedures } from './settings.ts';
import { setupProcedures } from './setup.ts';

/** GitHub: the connection and its repositories (Settings › GitHub), and each task's links. */
export const githubProcedures = { ...setupProcedures, ...settingsProcedures, ...linkProcedures };
