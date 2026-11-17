import { IconArrowsSort } from '@tabler/icons-react';
import { Button, DropdownMenu, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

type Option<Value extends string> = { value: Value; label: string };

/**
 * The Ordering menu in a list's filter bar: an icon button like Filter and Display,
 * with the orders to pick from and, when given, the direction.
 */
export const OrderMenu = <Value extends string>({
  value,
  options,
  onChange,
  descending,
  onDirection,
}: {
  value: Value;
  options: readonly Option<Value>[];
  onChange: (value: Value) => void;
  descending?: boolean;
  onDirection?: (descending: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const label = t('ordering', 'Ordering');

  return (
    <DropdownMenu>
      <IconTip label={label}>
        <DropdownMenu.Trigger
          render={<Button variant="ghost" size="icon" tone="muted" aria-label={label} />}
        >
          <IconArrowsSort className="size-4" />
        </DropdownMenu.Trigger>
      </IconTip>
      <DropdownMenu.Content align="end" className="w-48">
        <DropdownMenu.Label>{label}</DropdownMenu.Label>
        <DropdownMenu.RadioGroup
          value={value}
          onValueChange={(next: string) => {
            const picked = options.find((each) => each.value === next);

            if (picked) onChange(picked.value);
          }}
        >
          {options.map((each) => (
            <DropdownMenu.RadioItem key={each.value} value={each.value}>
              {each.label}
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
        {onDirection && (
          <>
            <DropdownMenu.Separator />
            <DropdownMenu.RadioGroup
              value={descending ? 'descending' : 'ascending'}
              onValueChange={(next: string) => onDirection(next === 'descending')}
            >
              <DropdownMenu.RadioItem value="ascending">
                {t('ascending', 'Ascending')}
              </DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="descending">
                {t('descending', 'Descending')}
              </DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
