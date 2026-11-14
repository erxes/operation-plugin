import { IconSearch } from '@tabler/icons-react';
import { InputGroup, Select } from 'erxes-ui';
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { STATUS_TYPE_LABELS, STATUS_TYPE_ORDER } from '../lib/types.ts';

/** A list's search box: full width on a phone, 12rem beside the filters when wide. */
export const SearchField = ({
  label,
  wide,
  value,
  onChange,
  inputRef,
}: {
  label: string;
  wide: boolean;
  value: string;
  onChange: (search: string) => void;
  /** For a shortcut that focuses the search. */
  inputRef?: Ref<HTMLInputElement>;
}) => (
  <label className={wide ? 'relative w-48 min-w-0 flex-none' : 'relative min-w-0 flex-1'}>
    <span className="sr-only">{label}</span>
    <InputGroup className="h-8">
      <InputGroup.Addon>
        <IconSearch className="size-4" aria-hidden />
      </InputGroup.Addon>
      <InputGroup.Input
        ref={inputRef}
        type="search"
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </InputGroup>
  </label>
);

/** Any status, or one status type. */
export const StatusTypeSelect = ({
  value,
  onChange,
}: {
  value: number | undefined;
  onChange: (statusType: number | undefined) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Select
      value={value ? String(value) : 'all'}
      onValueChange={(next) => onChange(next === 'all' ? undefined : Number(next))}
    >
      <Select.Trigger className="h-8 w-auto min-w-32" aria-label={t('status', 'Status')}>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value="all">{t('any-status', 'Any status')}</Select.Item>
        {STATUS_TYPE_ORDER.map((type) => {
          const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

          return (
            <Select.Item key={type} value={String(type)}>
              {t(key, english)}
            </Select.Item>
          );
        })}
      </Select.Content>
    </Select>
  );
};
