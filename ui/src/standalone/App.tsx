import { ORPCError } from '@orpc/client';
import { IconLock } from '@tabler/icons-react';
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { buttonVariants, Sidebar, Spinner, Toaster, themeState } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { Operation } from '../Operation.tsx';
import { orpc } from '../orpc.ts';
import { Header } from './Header.tsx';
import { i18n } from './i18n.ts';
import { SignedOutPage, SignInRefusedPage } from './SignInPages.tsx';

const statusOf = (error: unknown) => (error instanceof ORPCError ? error.status : null);

/** No session, or it ended: "Sign in with erxes" again and back to this page. */
const signIn = () => {
  const { pathname, search } = window.location;

  window.location.assign(`/auth/erxes?returnTo=${encodeURIComponent(pathname + search)}`);
};

const onError = (error: unknown) => {
  if (statusOf(error) === 401) signIn();
};

// No live signals reach a standalone page (they come through web), so a
// page refetches when it gets focus.
const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: { queries: { refetchOnWindowFocus: true, retry: 1 } },
});

const DARK = '(prefers-color-scheme: dark)';

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(DARK);

  query.addEventListener('change', onChange);

  return () => query.removeEventListener('change', onChange);
};

/** The chosen theme (light, dark or the system's) on <html>, as web sets it. */
const useTheme = () => {
  const theme = useAtomValue(themeState);
  const systemDark = useSyncExternalStore(subscribe, () => window.matchMedia(DARK).matches);
  const value = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    const html = document.documentElement;

    html.classList.remove(value === 'dark' ? 'light' : 'dark');
    html.classList.add(value);
    html.style.colorScheme = value;
  }, [value]);
};

const FullScreen = ({ children }: { children: ReactNode }) => (
  <div className="flex h-svh flex-col items-center justify-center">{children}</div>
);

const SignOut = () => {
  const { t } = useTranslation('operation');

  return (
    <form method="post" action="/auth/logout">
      <button type="submit" className={buttonVariants({ variant: 'outline' })}>
        {t('sign-out', 'Sign out')}
      </button>
    </form>
  );
};

/** Operation closed for this member: off the plan, or no Operation role. */
const Closed = ({ offPlan }: { offPlan: boolean }) => {
  const { t } = useTranslation('operation');

  return (
    <FullScreen>
      <EmptyState
        icon={<IconLock />}
        title={
          offPlan
            ? t('operation-off', 'Operation is not in your plan')
            : t('no-operation-role', 'You have no Operation role')
        }
        description={
          offPlan
            ? t('operation-off-hint', 'Your organisation turned Operation off. Its data is kept.')
            : t('no-operation-role-hint', 'Ask an owner in erxes to give you an Operation role.')
        }
        action={<SignOut />}
      />
    </FullScreen>
  );
};

/** Operation's pages under the header, once the session is known to be good. */
const SignedIn = () => {
  const account = useQuery(orpc.account.queryOptions());
  const status = statusOf(account.error);

  if (status === 401) {
    return (
      <FullScreen>
        <Spinner />
      </FullScreen>
    );
  }

  if (status === 402 || status === 403) return <Closed offPlan={status === 402} />;

  if (account.error) {
    return (
      <FullScreen>
        <ErrorState error={account.error} retry={() => void account.refetch()} />
      </FullScreen>
    );
  }

  if (!account.data) {
    return (
      <FullScreen>
        <Spinner />
      </FullScreen>
    );
  }

  return (
    <Sidebar.Provider
      className="relative h-svh w-screen overflow-hidden"
      sidebarKeyboardShortcut={false}
    >
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header account={account.data} />
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
          <Operation />
        </main>
      </div>
    </Sidebar.Provider>
  );
};

/**
 * Standalone Operation: what web provides the remote (query client, i18n,
 * router, URL state, theme), then the member's "Sign in with erxes" and the
 * same pages as inside erxes.
 */
export const App = () => {
  useTheme();

  return (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <BrowserRouter>
          <NuqsAdapter>
            <Toaster />
            <Routes>
              <Route path="/sign-in-refused" element={<SignInRefusedPage />} />
              <Route path="/signed-out" element={<SignedOutPage />} />
              <Route path="/operation/*" element={<SignedIn />} />
              <Route path="*" element={<Navigate to="/operation" replace />} />
            </Routes>
          </NuqsAdapter>
        </BrowserRouter>
      </I18nextProvider>
    </QueryClientProvider>
  );
};
