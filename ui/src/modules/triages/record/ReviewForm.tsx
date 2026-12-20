import { Button, Spinner, useFocusFirstField } from 'erxes-ui';
import { type ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * A review form inside the request's triage card: its title, rows, then Cancel and the action.
 * The request stays readable under it.
 */
export const ReviewForm = ({
  title,
  saveLabel,
  saving,
  destructive = false,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  saveLabel: string;
  saving: boolean;
  destructive?: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) => {
  const { t } = useTranslation('operation');
  const ref = useRef<HTMLFormElement>(null);

  useFocusFirstField(ref);

  return (
    <form
      ref={ref}
      noValidate
      aria-label={title}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="flex flex-col gap-3">{children}</div>
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button
          type="submit"
          size="sm"
          variant={destructive ? 'destructive' : 'default'}
          disabled={saving}
        >
          {saving && <Spinner size="sm" />}
          {saveLabel}
        </Button>
      </div>
    </form>
  );
};
