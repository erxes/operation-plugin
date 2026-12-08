import { Button, Sheet, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

/** A sheet form's footer: Cancel, and the submit button with a spinner while it works. */
export const SheetActions = ({
  label,
  busy,
  disabled,
  close,
}: {
  label: string;
  busy: boolean;
  disabled: boolean;
  close: () => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Sheet.Footer className="flex items-center justify-end">
      <Button type="button" variant="outline" onClick={close} disabled={busy}>
        {t('cancel', 'Cancel')}
      </Button>
      <Button type="submit" disabled={busy || disabled}>
        {busy && <Spinner size="sm" />}
        {label}
      </Button>
    </Sheet.Footer>
  );
};
