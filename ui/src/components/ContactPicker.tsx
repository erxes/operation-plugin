import { IconExternalLink } from '@tabler/icons-react';
import { Button, buttonVariants } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { type ContactKind, useContactHref, useContactOptions } from '../lib/contacts.ts';
import { STANDALONE } from '../lib/host.ts';
import { Picker } from './Picker.tsx';

/** A record's one customer or company, picked from core's, with a link to it. */
export const ContactPicker = ({
  kind,
  value,
  onChange,
}: {
  kind: ContactKind;
  value: string | null;
  onChange: (id: string | null) => void;
}) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useState('');
  const { options, loading, error } = useContactOptions(kind, search, value);
  const label = kind === 'customer' ? t('customer', 'Customer') : t('company', 'Company');

  return (
    <div className="flex min-w-0 items-center">
      <div className="min-w-0 flex-1">
        <Picker
          variant="cell"
          label={label}
          options={options}
          value={value}
          onChange={onChange}
          onSearch={setSearch}
          loading={loading}
          none={t('none', 'None')}
          empty={
            error
              ? t('contacts-unavailable', "You can't see contacts")
              : t('no-contacts', 'No matches')
          }
        />
      </div>
      {value && <OpenContact kind={kind} id={value} label={label} />}
    </div>
  );
};

/** A link to the contact's page in erxes: web's own page inside erxes, a new tab from standalone. */
const OpenContact = ({ kind, id, label }: { kind: ContactKind; id: string; label: string }) => {
  const { t } = useTranslation('operation');
  const href = useContactHref(kind, id);
  const name = t('open-contact', 'Open {{label}}', { label: label.toLowerCase() });

  if (!href) return null;

  if (STANDALONE) {
    return (
      <a
        className={buttonVariants({ variant: 'ghost', size: 'icon' })}
        href={href}
        target="_blank"
        rel="noreferrer"
        aria-label={name}
      >
        <IconExternalLink />
      </a>
    );
  }

  return (
    <Button variant="ghost" size="icon" aria-label={name} render={<Link to={href} />}>
      <IconExternalLink />
    </Button>
  );
};
