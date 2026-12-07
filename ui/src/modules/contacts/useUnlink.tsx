import { useMutation } from '@tanstack/react-query';
import { toast, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { type ContactField, contactPatch } from './connect/connectRecord.ts';
import { useContactName } from './connect/useContactName.ts';

/**
 * Unlink on a contact's tab: asks first, then takes the task or project off this customer or
 * company. The record stays in Operation, and Connect links it again.
 */
export const useUnlink = (kind: 'task' | 'project', field: ContactField, contactId: string) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const contact = useContactName(field, contactId);

  const done = () =>
    toast({
      title:
        kind === 'task'
          ? t('task-unlinked', 'Task unlinked')
          : t('project-unlinked', 'Project unlinked'),
    });

  const task = useMutation(
    orpc.tasks.update.mutationOptions(useMutationHandlers([orpc.tasks.key()], done)),
  );

  const project = useMutation(
    orpc.projects.update.mutationOptions(useMutationHandlers([orpc.projects.key()], done)),
  );

  const save = kind === 'task' ? task : project;

  return {
    unlink: (id: string, name: string) => {
      const message = t('unlink-confirm', 'Unlink {{name}} from {{contact}}?', {
        name,
        contact: contact || t('this-contact', 'this contact'),
      });

      void confirm({
        message,
        options: {
          okLabel: t('unlink', 'Unlink'),
          description: t(
            'unlink-confirm-hint',
            'It stays in Operation, and you can connect it again.',
          ),
        },
      }).then(() => save.mutate(contactPatch(id, field, null)));
    },
    /** The record an unlink is saving, so its button waits. */
    unlinking: save.isPending ? save.variables.id : undefined,
  };
};
