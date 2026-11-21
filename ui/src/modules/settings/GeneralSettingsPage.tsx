import { IconSettings } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Form, toast } from 'erxes-ui';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Picker } from '~/components/Picker.tsx';
import { ErrorState, Loading } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { SettingsPage } from './SettingsPage.tsx';

// `UTC`, the organisation's default, is not in the browser's list of zones.
const ZONES = ['UTC', ...Intl.supportedValuesOf('timeZone')].map((zone) => ({
  value: zone,
  label: zone.replaceAll('_', ' '),
}));

type GeneralValues = { timezone: string };

/** The organisation's Operation settings; read-only without `settings.manage`. */
const GeneralForm = ({ values, canEdit }: { values: GeneralValues; canEdit: boolean }) => {
  const { t } = useTranslation('operation');
  const form = useForm<GeneralValues>({ defaultValues: values });

  const update = useMutation(
    orpc.settings.update.mutationOptions(useMutationHandlers([orpc.settings.key()])),
  );

  const submit = form.handleSubmit((next) =>
    update.mutate(next, {
      onSuccess: (saved) => {
        form.reset(saved);
        toast({ variant: 'success', title: t('settings-saved', 'Settings saved') });
      },
    }),
  );

  return (
    <Form {...form}>
      <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void submit(event)}>
        <Form.Section
          title={t('time-zone', 'Time zone')}
          description={t(
            'time-zone-hint',
            'Cycles start and end at midnight here, and progress charts count days in it.',
          )}
        >
          <Form.Field
            control={form.control}
            name="timezone"
            render={({ field }) => (
              <Picker
                variant="outline"
                className="w-full max-w-md"
                label={t('time-zone', 'Time zone')}
                disabled={!canEdit}
                value={field.value}
                onChange={(timezone) => timezone && field.onChange(timezone)}
                options={ZONES}
              />
            )}
          />
        </Form.Section>
        {canEdit && <Form.SaveBar saving={update.isPending} />}
      </form>
    </Form>
  );
};

/** Settings › General. */
export const GeneralSettingsPage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const settings = useQuery(orpc.settings.get.queryOptions());
  const canEdit = me.can('settings.manage');

  return (
    <SettingsPage
      crumbs={[{ label: t('general', 'General'), to: paths.settingsGeneral, icon: IconSettings }]}
    >
      {me.loaded && !canEdit && (
        <p className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">
          {t('general-read-only', 'Only members who manage settings can change these.')}
        </p>
      )}
      {settings.error ? (
        <ErrorState error={settings.error} retry={() => void settings.refetch()} />
      ) : !settings.data ? (
        <Loading />
      ) : (
        <GeneralForm key={settings.data.timezone} values={settings.data} canEdit={canEdit} />
      )}
    </SettingsPage>
  );
};
