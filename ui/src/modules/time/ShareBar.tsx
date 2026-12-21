import { cn } from 'erxes-ui';

/** A part of a whole as a bar `share` percent wide, red once `over`; the text beside it says it. */
export const ShareBar = ({ share, over = false }: { share: number; over?: boolean }) => {
  const cssVariables: Record<`--${string}`, string> = { '--bar-width': `${share}%` };

  return (
    <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span
        aria-hidden
        className={cn('w-(--bar-width)', over ? 'bg-destructive' : 'bg-primary')}
        style={cssVariables}
      />
    </span>
  );
};
