import { z } from 'zod';
import { PLUGIN } from '~/orpc.ts';

/**
 * "Connect task" and "Connect project": actions in core's side panel, not records. A contact's tab
 * opens one with `openNew(type, { contentType, contentId })` on top of the contact; nothing is
 * created, so the panel's Back returns to the contact.
 */
export const TASK_CONNECT_TYPE = `${PLUGIN}:taskConnection`;

export const PROJECT_CONNECT_TYPE = `${PLUGIN}:projectConnection`;

/** The contact a Connect panel links to: core's customer or company. */
export const ConnectTarget = z.object({
  contentType: z.enum(['core:customer', 'core:company']),
  contentId: z.string().min(1),
});

export type ConnectTarget = z.infer<typeof ConnectTarget>;

/** A customer's records name it in `customerId`, a company's in `companyId`. */
export type ContactField = 'customerId' | 'companyId';

export const contactField = (contentType: string): ContactField =>
  contentType === 'core:company' ? 'companyId' : 'customerId';

/** The update that sets one contact field, typed for `tasks.update` and `projects.update`. */
export const contactPatch = (id: string, field: ContactField, contactId: string | null) =>
  field === 'customerId' ? { id, customerId: contactId } : { id, companyId: contactId };
