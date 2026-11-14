import { cn } from 'erxes-ui';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * A record's name, edited in place: it wraps instead of cutting off long
 * names, saves on blur, and Enter saves rather than adding a line.
 */
export const TitleInput = ({
  value,
  onSave,
  disabled,
  className,
}: {
  value: string;
  onSave: (name: string) => void;
  disabled?: boolean;
  className?: string;
}) => {
  const { t } = useTranslation('operation');
  const [name, setName] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  // Escape blurs too; the blur then puts the saved name back instead of saving.
  const cancelled = useRef(false);

  // Grow with the text; rows={1} alone keeps one line and scrolls. Runs after
  // every render, so typing, a reset on blur and the first paint all resize.
  useLayoutEffect(() => {
    const element = ref.current;

    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  });

  return (
    <textarea
      ref={ref}
      aria-label={t('name', 'Name')}
      rows={1}
      maxLength={500}
      readOnly={disabled}
      value={name}
      className={cn(
        'w-full resize-none overflow-hidden bg-transparent font-semibold leading-tight outline-none',
        className,
      )}
      onChange={(event) => setName(event.target.value.replace(/\n/g, ' '))}
      onBlur={() => {
        const next = name.trim();

        if (cancelled.current || !next) setName(value);
        else if (next !== value) onSave(next);
        cancelled.current = false;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }

        if (event.key === 'Escape') {
          cancelled.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
};
