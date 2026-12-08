import { eq } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { discordReports } from '#/db/discordCustomers.ts';
import { reads } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';

// Who reported a task or triage request from Discord: "Reported in Discord by @user" on its page.

const Report = createSelectSchema(discordReports).pick({
  discordUserId: true,
  username: true,
  displayName: true,
  guildId: true,
  channelId: true,
  createdAt: true,
});

const report = reads(PERMISSIONS.taskView)
  .route({
    summary: 'The Discord account that reported a task or triage request with /triage new, or null',
  })
  .input(z.object({ recordId: Id }))
  .output(Report.nullable())
  .handler(async ({ input, context: { tx } }) => {
    const [row] = await tx
      .select({
        discordUserId: discordReports.discordUserId,
        username: discordReports.username,
        displayName: discordReports.displayName,
        guildId: discordReports.guildId,
        channelId: discordReports.channelId,
        createdAt: discordReports.createdAt,
      })
      .from(discordReports)
      .where(eq(discordReports.recordId, input.recordId));

    return row ?? null;
  });

export const reportProcedures = { report };
