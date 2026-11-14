import type { ReactNode } from 'react';

/** A label and its control, in a record's side panel. */
export const PropertyRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <div
    className="grid items-center gap-2 text-sm"
    style={{ gridTemplateColumns: '6.5rem minmax(0, 1fr)' }}
  >
    <span className="text-xs text-muted-foreground">{label}</span>
    <div className="min-w-0">{children}</div>
  </div>
);
