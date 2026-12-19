import { Form, IconPicker, Input, Select, Switch, Textarea } from 'erxes-ui';
import { useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ESTIMATE_TYPES } from '~/lib/types.ts';
import type { TeamValues } from './teamValues.ts';

const ESTIMATES: [value: number, key: string, english: string][] = [
  [ESTIMATE_TYPES.notInUse, 'estimate-off', 'Not in use'],
  [ESTIMATE_TYPES.linear, 'estimate-linear', 'Linear (1, 2, 3, 4, 5)'],
  [ESTIMATE_TYPES.fibonacci, 'estimate-fibonacci', 'Fibonacci (1, 2, 3, 5, 8)'],
  [ESTIMATE_TYPES.exponential, 'estimate-exponential', 'Exponential (1, 2, 4, 8, 16)'],
];

/** How long a done or cancelled task stays in lists before it is archived; 0 never. */
const ARCHIVE_MONTHS = [0, 1, 3, 6, 12] as const satisfies TeamValues['autoArchiveMonths'][];

/** Done and cancelled tasks leave lists this long after they closed. */
const AutoArchiveField = ({ disabled }: { disabled: boolean }) => {
  const { t } = useTranslation('operation');
  const { control } = useFormContext<TeamValues>();

  return (
    <Form.Field
      control={control}
      name="autoArchiveMonths"
      render={({ field }) => (
        <Form.Item>
          <Form.Label>{t('auto-archive', 'Auto-archive')}</Form.Label>
          <Form.Description>
            {t(
              'auto-archive-hint',
              'Archive done and cancelled tasks this long after they closed. They can be restored.',
            )}
          </Form.Description>
          <Select
            disabled={disabled}
            value={String(field.value)}
            onValueChange={(value) => {
              const months = ARCHIVE_MONTHS.find((each) => String(each) === value);

              if (months !== undefined) field.onChange(months);
            }}
          >
            <Form.Control>
              <Select.Trigger className="h-8 w-full max-w-md">
                <Select.Value />
              </Select.Trigger>
            </Form.Control>
            <Select.Content>
              {ARCHIVE_MONTHS.map((months) => (
                <Select.Item key={months} value={String(months)}>
                  {months === 0
                    ? t('auto-archive-never', 'Never')
                    : t('auto-archive-months', 'After {{count}} months', { count: months })}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </Form.Item>
      )}
    />
  );
};

/** Icon, name and description: how the team shows in the sidebar and pickers. */
export const TeamDetailsSection = ({ disabled = false }: { disabled?: boolean }) => {
  const { t } = useTranslation('operation');
  const { control } = useFormContext<TeamValues>();

  return (
    <Form.Section
      title={t('team-details', 'Team')}
      description={t('team-details-hint', 'How the team shows in the sidebar and pickers.')}
    >
      <div className="flex items-start gap-2">
        {/* IconPicker grows to fill a row; without the wrapper it squeezed the name to nothing. */}
        <div className="shrink-0 pt-6">
          <Form.Field
            control={control}
            name="icon"
            render={({ field }) => (
              <IconPicker
                aria-label={t('icon', 'Icon')}
                disabled={disabled}
                value={field.value}
                onValueChange={(icon) => icon && field.onChange(icon)}
              />
            )}
          />
        </div>
        <Form.Field
          control={control}
          name="name"
          rules={{ validate: (name) => Boolean(name.trim()) || t('name-required', 'Enter a name') }}
          render={({ field }) => (
            <Form.Item className="min-w-0 flex-1">
              <Form.Label required>{t('name', 'Name')}</Form.Label>
              <Form.Control>
                <Input {...field} maxLength={200} disabled={disabled} />
              </Form.Control>
              <Form.Message />
            </Form.Item>
          )}
        />
      </div>
      <Form.Field
        control={control}
        name="description"
        render={({ field }) => (
          <Form.Item>
            <Form.Label>{t('description', 'Description')}</Form.Label>
            <Form.Control>
              <Textarea {...field} rows={3} maxLength={5000} disabled={disabled} />
            </Form.Control>
          </Form.Item>
        )}
      />
    </Form.Section>
  );
};

/** A setting turned on or off, with what it does under its name. */
const SwitchField = ({
  name,
  label,
  hint,
  disabled,
}: {
  name: 'cycleEnabled' | 'triageEnabled';
  label: string;
  hint: string;
  disabled: boolean;
}) => {
  const { control } = useFormContext<TeamValues>();

  return (
    <Form.Field
      control={control}
      name={name}
      render={({ field }) => (
        <Form.Item orientation="horizontal">
          <div className="flex flex-col gap-1 pr-4">
            <Form.Label>{label}</Form.Label>
            <Form.Description>{hint}</Form.Description>
          </div>
          <Form.Control>
            <Switch checked={field.value} disabled={disabled} onCheckedChange={field.onChange} />
          </Form.Control>
        </Form.Item>
      )}
    />
  );
};

/** Estimates, cycles, triage and auto-archive. */
export const TeamWorkflowSection = ({ disabled = false }: { disabled?: boolean }) => {
  const { t } = useTranslation('operation');
  const { control } = useFormContext<TeamValues>();

  return (
    <Form.Section
      title={t('workflow', 'Workflow')}
      description={t('workflow-hint', 'How the team sizes and plans its work.')}
    >
      <Form.Field
        control={control}
        name="estimateType"
        render={({ field }) => (
          <Form.Item>
            <Form.Label>{t('estimates', 'Estimates')}</Form.Label>
            <Select
              disabled={disabled}
              value={String(field.value)}
              onValueChange={(value) => field.onChange(Number(value))}
            >
              <Form.Control>
                <Select.Trigger className="h-8 w-full max-w-md">
                  <Select.Value />
                </Select.Trigger>
              </Form.Control>
              <Select.Content>
                {ESTIMATES.map(([value, key, english]) => (
                  <Select.Item key={value} value={String(value)}>
                    {t(key, english)}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </Form.Item>
        )}
      />
      <SwitchField
        name="cycleEnabled"
        label={t('cycles', 'Cycles')}
        hint={t(
          'cycles-setting-hint',
          'Plan work in fixed stretches; open tasks roll over to the next.',
        )}
        disabled={disabled}
      />
      <SwitchField
        name="triageEnabled"
        label={t('triage', 'Triage')}
        hint={t(
          'triage-setting-hint',
          'Take requests that the team reviews before they become tasks.',
        )}
        disabled={disabled}
      />
      <AutoArchiveField disabled={disabled} />
    </Form.Section>
  );
};
