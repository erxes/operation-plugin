import { PanelFormRow } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ContactPicker } from './ContactPicker.tsx';

type Contacts = { customerId: string | null; companyId: string | null };

/** Whom a new task, request or project is for. */
export const ContactFormRows = ({
  draft,
  set,
}: {
  draft: Contacts;
  set: (changes: Partial<Contacts>) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PanelFormRow label={t('customer', 'Customer')}>
        <ContactPicker
          kind="customer"
          value={draft.customerId}
          onChange={(customerId) => set({ customerId })}
        />
      </PanelFormRow>
      <PanelFormRow label={t('company', 'Company')}>
        <ContactPicker
          kind="company"
          value={draft.companyId}
          onChange={(companyId) => set({ companyId })}
        />
      </PanelFormRow>
    </>
  );
};
