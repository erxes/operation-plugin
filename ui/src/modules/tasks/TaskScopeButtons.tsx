import { IconArchive } from '@tabler/icons-react';
import { Button, TabButton } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useTaskSearch } from './useTaskSearch.ts';

// The bar's buttons that choose which tasks show: on "My tasks", assigned or created; anywhere,
// the archived ones.

/** On "My tasks": the ones assigned to me, or the ones I created. */
export const WhoTabs = () => {
  const { t } = useTranslation('operation');
  const [search, set] = useTaskSearch();
  const who = search.who ?? 'assigned';

  return (
    <>
      <TabButton
        type="button"
        active={who === 'assigned'}
        aria-current={who === 'assigned' ? 'page' : undefined}
        onClick={() => void set({ who: null })}
      >
        {t('assigned', 'Assigned')}
      </TabButton>
      <TabButton
        type="button"
        active={who === 'created'}
        aria-current={who === 'created' ? 'page' : undefined}
        onClick={() => void set({ who: 'created' })}
      >
        {t('created', 'Created')}
      </TabButton>
    </>
  );
};

/** Archived tasks in place of the rest, until pressed again. */
export const ArchivedToggle = () => {
  const { t } = useTranslation('operation');
  const [search, set] = useTaskSearch();
  const on = Boolean(search.archived);

  return (
    <Button
      size="sm"
      variant={on ? 'secondary' : 'ghost'}
      aria-pressed={on}
      onClick={() => void set({ archived: on ? null : 'yes' })}
    >
      <IconArchive />
      {t('archived', 'Archived')}
    </Button>
  );
};
