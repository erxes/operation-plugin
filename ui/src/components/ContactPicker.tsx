import { contactQueries, contactSearchQueries } from '@erxes/core-contract/client';
import { ContactRelationInput, type TContactKind } from 'erxes-ui';
import { useId } from 'react';

/**
 * A record's one customer or company: erxes-ui's contact field, as core's own panels draw it.
 * The contact opens in core's side panel; a small button adds or changes it.
 */
export const ContactPicker = ({
  kind,
  value,
  onChange,
  disabled = false,
}: {
  kind: TContactKind;
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
}) => {
  const scope = useId();

  return (
    <ContactRelationInput
      kind={kind}
      value={value ? [value] : []}
      multiple={false}
      scope={`operation-contact.${scope}`}
      contacts={contactQueries}
      contactSearch={contactSearchQueries}
      onValueChange={disabled ? undefined : ([next]) => onChange(next ?? null)}
    />
  );
};
