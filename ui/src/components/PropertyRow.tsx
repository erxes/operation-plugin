import type { ReactNode } from 'react';

/** A label and its control, in a record's side panel. */
export const PropertyRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center gap-2 text-sm">
    <span className="mr-2 w-24 shrink-0 text-xs text-muted-foreground">{label}</span>
    <div className="min-w-0 flex-1">{children}</div>
  </div>
);
