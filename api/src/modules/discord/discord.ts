import { accountProcedures } from './accounts.ts';
import { channelProcedures } from './channels.ts';
import { commandProcedures } from './commands.ts';
import { connectionProcedures } from './connections.ts';
import { customerChannelProcedures } from './customerChannels.ts';
import { linkingProcedures } from './linking.ts';
import { memberProcedures } from './members.ts';
import { reportProcedures } from './reports.ts';

/**
 * Discord: the servers (Settings › Discord), each team's channels, and members' linked Discord
 * accounts.
 */
export const discordProcedures = {
  ...connectionProcedures,
  ...linkingProcedures,
  ...channelProcedures,
  ...accountProcedures,
  ...memberProcedures,
  ...commandProcedures,
  ...customerChannelProcedures,
  ...reportProcedures,
};
