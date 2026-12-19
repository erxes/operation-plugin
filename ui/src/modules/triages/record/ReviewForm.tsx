import { PanelFormLayout } from 'erxes-ui';
import type { ReactNode } from 'react';

/** A review form's frame: its rows, then Cancel and the action. */
export const ReviewForm = ({
  title,
  saveLabel,
  saving,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  saveLabel: string;
  saving: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) => (
  <form
    noValidate
    className="flex min-h-0 w-full flex-1 flex-col"
    onSubmit={(event) => {
      event.preventDefault();
      onSubmit();
    }}
  >
    <PanelFormLayout onCancel={onCancel} saving={saving} saveLabel={saveLabel}>
      <h2 className="pb-2 text-sm font-medium">{title}</h2>
      {children}
    </PanelFormLayout>
  </form>
);
