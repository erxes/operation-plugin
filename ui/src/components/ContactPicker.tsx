import { contactQueries } from '@erxes/core-contract/client';
import { IconPlus } from '@tabler/icons-react';
import { ContactLink, cn } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ContactKind, useContactOptions } from '../lib/contacts.ts';
import { Picker } from './Picker.tsx';

const CONTENT_TYPES = { customer: 'core:customer', company: 'core:company' } as const;

/** A core customer or company: its avatar and name; a click opens it in core's side panel. */
const Contact = ({ kind, id }: { kind: ContactKind; id: string }) => (
  <ContactLink contentType={CONTENT_TYPES[kind]} contentId={id} contacts={contactQueries} />
);

/** Picks one of core's customers or companies. */
const ContactSearch = ({
  kind,
  value,
  onChange,
  className,
  display,
}: {
  kind: ContactKind;
  value: string | null;
  onChange: (id: string | null) => void;
  className?: string;
  display?: React.ReactNode;
}) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useState('');
  const { options, loading, error } = useContactOptions(kind, search, value);

  return (
    <Picker
      variant="ghost"
      className={className}
      label={kind === 'customer' ? t('customer', 'Customer') : t('company', 'Company')}
      options={options}
      value={value}
      onChange={onChange}
      onSearch={setSearch}
      loading={loading}
      none={t('none', 'None')}
      display={display}
      empty={
        error ? t('contacts-unavailable', "You can't see contacts") : t('no-contacts', 'No matches')
      }
    />
  );
};

/**
 * A record's one customer or company, drawn as core's contact links are: the contact, then a
 * muted button that shows on hover to change it; with none, "+ Add customer".
 */
export const ContactPicker = ({
  kind,
  value,
  onChange,
  disabled = false,
}: {
  kind: ContactKind;
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
}) => {
  const { t } = useTranslation('operation');

  const add =
    kind === 'customer' ? t('add-customer', 'Add customer') : t('add-company', 'Add company');

  return (
    <div className="group/relations flex min-h-7 min-w-0 items-center gap-1 px-1">
      {value && (
        <div className="flex min-w-0 overflow-hidden">
          <Contact kind={kind} id={value} />
        </div>
      )}
      {!value && disabled && (
        <span className="px-1 text-xs text-muted-foreground">{t('none', 'None')}</span>
      )}
      {!disabled && (
        <ContactSearch
          kind={kind}
          value={value}
          onChange={onChange}
          className={cn(
            'w-auto',
            value &&
              'opacity-0 group-hover/relations:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100',
          )}
          display={
            <>
              <IconPlus aria-hidden="true" />
              {value ? (
                <span className="sr-only">{t('change', 'Change')}</span>
              ) : (
                <span className="font-normal">{add}</span>
              )}
            </>
          }
        />
      )}
    </div>
  );
};
