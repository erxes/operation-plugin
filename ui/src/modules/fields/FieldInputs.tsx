import {
  DatePicker,
  LookupPicker,
  NumberField,
  Switch,
  TextField,
  type TDataValue,
  textOf,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MultiPicker, Picker } from '~/components/Picker.tsx';
import { type Field, kindOf, textsOf } from './fieldKinds.ts';
import {
  pickedIds,
  pickedValue,
  picksMany,
  recordSourceOf,
  useRecordOptions,
} from './recordOptions.ts';

/** A day as core stores a date value, `YYYY-MM-DD`. */
const dayText = (day: Date) =>
  [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

/** The records a member or relation field links, picked by name; ids only show with no lookup. */
const RecordFieldInput = ({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: TDataValue | undefined;
  onChange: (value: TDataValue) => void;
}) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useState('');
  const source = recordSourceOf(field);
  const ids = pickedIds(value);
  const lookup = useRecordOptions(field, ids, search);

  if (!source || !lookup) return <span className="truncate">{ids.join(', ')}</span>;

  return (
    <LookupPicker
      lookup={lookup}
      value={ids}
      multiple={picksMany(field)}
      placeholder={
        field.settings.placeholder ??
        t(
          source.kind === 'member' ? 'pick-member' : 'pick-record',
          source.kind === 'member' ? 'Pick a team member' : 'Pick a record',
        )
      }
      // Team members are few and filter in the list; other records are searched in core.
      onSearchChange={source.kind === 'member' ? undefined : setSearch}
      onValueChange={(next) => onChange(pickedValue(field, next))}
    />
  );
};

/** One field's value in a create form, by the input its type takes; null clears it. */
export const FieldInput = ({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: TDataValue | undefined;
  onChange: (value: TDataValue) => void;
}) => {
  const { t } = useTranslation('operation');
  const options = field.options.map(({ value: option, label }) => ({ value: option, label }));
  const empty = t('empty', 'Empty');
  const scope = `operation-new.fields.${field.id}`;

  switch (kindOf(field)) {
    case 'records':
      return <RecordFieldInput field={field} value={value} onChange={onChange} />;
    case 'number':
      return (
        <NumberField
          scope={scope}
          value={typeof value === 'number' ? value : 0}
          placeholder={field.label}
          onSave={onChange}
        />
      );
    case 'date':
      return (
        <DatePicker
          value={typeof value === 'string' ? new Date(`${value}T00:00`) : undefined}
          onChange={(day) => onChange(day instanceof Date ? dayText(day) : null)}
          placeholder={field.label}
          clearable
        />
      );
    case 'select':
      return (
        <Picker
          label={field.label}
          placeholder={field.settings.placeholder ?? empty}
          options={options}
          value={textOf(value) || null}
          onChange={onChange}
          none={empty}
          variant="outline"
        />
      );
    case 'multiselect':
      return (
        <MultiPicker
          label={field.label}
          placeholder={field.settings.placeholder ?? empty}
          options={options}
          values={textsOf(value)}
          onChange={(next) => onChange(next.length > 0 ? next : null)}
          variant="outline"
        />
      );
    case 'boolean':
      return (
        <Switch
          aria-label={field.label}
          checked={value === true}
          onCheckedChange={onChange}
          className="mx-2"
        />
      );
    default:
      return (
        <TextField
          scope={scope}
          value={textOf(value)}
          placeholder={field.label}
          onSave={(next) => onChange(next.trim() || null)}
        />
      );
  }
};
