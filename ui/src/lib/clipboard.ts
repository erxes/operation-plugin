import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

/** Copies text, with a toast either way. */
export const useClipboard = () => {
  const { t } = useTranslation('operation');

  return async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: t('copied-to-clipboard', 'Copied to clipboard') });
    } catch (error) {
      toast({
        variant: 'destructive',
        title: t('copy-failed', 'Could not copy'),
        description:
          error instanceof Error
            ? error.message
            : t('clipboard-unavailable', 'Clipboard unavailable'),
      });
    }
  };
};

/** A page's address on this site, for Copy link. */
export const linkTo = (path: string) => new URL(path, window.location.origin).href;
