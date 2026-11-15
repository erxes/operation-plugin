import { Company } from '@erxes/core-contract/companies';
import { Customer } from '@erxes/core-contract/customers';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { asksCore } from '#/orpc.ts';
import { listInput, Lookup } from './members.ts';

// Tasks, projects and triage requests point at core's customers and
// companies. These name and pick them through Operation, with its own token
// (`customers:read`), for standalone Operation. Only what names a contact
// leaves core.

const CustomerName = Customer.pick({
  id: true,
  firstName: true,
  middleName: true,
  lastName: true,
  primaryEmail: true,
  primaryPhone: true,
});

const CompanyName = Company.pick({
  id: true,
  primaryName: true,
  primaryEmail: true,
  primaryPhone: true,
});

const customers = asksCore(PERMISSIONS.taskView)
  .input(Lookup)
  .output(z.array(CustomerName))
  .handler(async ({ input, context: { core, member } }) => {
    if (input.ids?.length === 0) return [];

    const page = await core.forOrg(member.orgId).customers.list(listInput(input));

    return page.data;
  });

const companies = asksCore(PERMISSIONS.taskView)
  .input(Lookup)
  .output(z.array(CompanyName))
  .handler(async ({ input, context: { core, member } }) => {
    if (input.ids?.length === 0) return [];

    const page = await core.forOrg(member.orgId).companies.list(listInput(input));

    return page.data;
  });

export const contactProcedures = { customers, companies };
