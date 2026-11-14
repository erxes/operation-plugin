import { IconSettings } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Label, PageContainer, PageHeader } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PageTitle } from '../components/PageTitle.tsx';
import { Picker } from '../components/Picker.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { orpc } from '../orpc.ts';

const ZONES = Intl.supportedValuesOf('timeZone');

export const GeneralSettingsPage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const settings = useQuery(orpc.settings.get.queryOptions());

  const update = useMutation(
    orpc.settings.update.mutationOptions(useMutationHandlers([orpc.settings.key()])),
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <PageTitle
            items={[
              { label: t('general', 'General'), to: paths.settingsGeneral, icon: IconSettings },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
        {settings.error ? (
          <ErrorState error={settings.error} retry={() => void settings.refetch()} />
        ) : !settings.data ? (
          <Loading />
        ) : (
          <section className="flex flex-col gap-2 rounded-lg border p-4">
            <Label>{t('time-zone', 'Time zone')}</Label>
            <p className="text-xs text-muted-foreground">
              {t(
                'time-zone-hint',
                'Cycles start and end at midnight here, and progress charts count days in it.',
              )}
            </p>
            <Picker
              variant="outline"
              className="w-full max-w-md"
              label={t('time-zone', 'Time zone')}
              disabled={!me.can('settings.manage')}
              value={settings.data.timezone}
              onChange={(timezone) => timezone && update.mutate({ timezone })}
              options={ZONES.map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') }))}
            />
          </section>
        )}
      </div>
    </PageContainer>
  );
};
