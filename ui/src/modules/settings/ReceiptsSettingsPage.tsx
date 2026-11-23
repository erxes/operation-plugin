import { IconReceipt } from '@tabler/icons-react';
import { buttonVariants, Form, ReceiptPrintSettings } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/layout/paths.ts';
import { PLUGIN } from '~/orpc.ts';
import { SettingsPage } from './SettingsPage.tsx';

/** Core's eBarimt integration, which issues the receipts. */
const EBARIMT_SETTINGS = '/settings/integrations/ebarimt';

/** Settings › Receipts: how Operation's receipts print, with core's eBarimt editor and preview. */
export const ReceiptsSettingsPage = () => {
  const { t } = useTranslation('operation');

  return (
    <SettingsPage
      crumbs={[{ label: t('receipts', 'Receipts'), to: paths.settingsReceipts, icon: IconReceipt }]}
    >
      <Form.Section
        title={t('receipts', 'Receipts')}
        description={t(
          'receipts-hint',
          "E-barimt in erxes issues Operation's receipts. Set it up there, then choose how they print here.",
        )}
      >
        <div>
          <Link to={EBARIMT_SETTINGS} className={buttonVariants({ variant: 'outline' })}>
            {t('set-up-ebarimt', 'Set up e-barimt')}
          </Link>
        </div>
      </Form.Section>
      <Form.Section
        title={t('printing', 'Printing')}
        description={t(
          'printing-hint',
          "How Operation's receipts print: the paper, the parts and your text.",
        )}
      >
        <ReceiptPrintSettings plugin={PLUGIN} />
      </Form.Section>
    </SettingsPage>
  );
};
