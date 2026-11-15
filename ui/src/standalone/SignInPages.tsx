import { IconLogin } from '@tabler/icons-react';
import { buttonVariants, Card } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

/** The signed-out pages' frame: Operation's name, a title, what to do, and the way in. */
const SignInCard = ({
  title,
  description,
  footer,
}: {
  title: string;
  description: ReactNode;
  footer: ReactNode;
}) => {
  const { t } = useTranslation('operation');

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 bg-muted p-4">
      <p className="text-sm font-semibold text-muted-foreground">{t('operation', 'Operation')}</p>
      <Card className="w-full max-w-sm">
        <Card.Header>
          <Card.Title>
            <h1>{title}</h1>
          </Card.Title>
          <Card.Description>{description}</Card.Description>
        </Card.Header>
        <Card.Footer>
          <div className="flex flex-wrap gap-2">{footer}</div>
        </Card.Footer>
      </Card>
    </main>
  );
};

const SignInButton = ({ label }: { label: string }) => (
  <a className={buttonVariants()} href="/auth/erxes">
    <IconLogin />
    {label}
  </a>
);

/** Why the sign-in didn't open Operation, from the server's redirect (`/sign-in-refused?reason=`). */
const useReason = () => {
  const { t } = useTranslation('operation');
  const [params] = useSearchParams();

  switch (params.get('reason')) {
    case 'cancelled':
      return t('sign-in-cancelled', 'erxes did not sign you in, so Operation stayed closed.');
    case 'expired':
      return t(
        'sign-in-expired',
        'The erxes sign-in took too long or was used already. Start it again.',
      );
    case 'other-organisation':
      return t(
        'sign-in-other-organisation',
        'That erxes sign-in belongs to another organisation. Sign in to this organisation in erxes.',
      );
    default:
      return t('sign-in-failed', 'erxes could not finish the sign-in. Try again in a moment.');
  }
};

/** The sign-in was refused: why, and the way back in. */
export const SignInRefusedPage = () => {
  const { t } = useTranslation('operation');

  return (
    <SignInCard
      title={t('sign-in-refused', 'Operation did not open')}
      description={useReason()}
      footer={<SignInButton label={t('try-again', 'Try again')} />}
    />
  );
};

/** After "Sign out": the session ended here and at erxes. */
export const SignedOutPage = () => {
  const { t } = useTranslation('operation');

  return (
    <SignInCard
      title={t('signed-out', 'You signed out')}
      description={t('signed-out-hint', 'Your Operation session ended here and at erxes.')}
      footer={<SignInButton label={t('sign-in-with-erxes', 'Sign in with erxes')} />}
    />
  );
};
