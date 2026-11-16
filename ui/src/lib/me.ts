import { useQuery } from '@tanstack/react-query';
import { orpc, statusOf } from '../orpc.ts';

/** The signed-in member. The API decides; this only hides what would be refused. */
export const useMe = () => {
  const { data, error } = useQuery({
    ...orpc.settings.me.queryOptions(),
    staleTime: 5 * 60_000,
    // A refusal stays one, so the page says so at once.
    retry: (count, failure) => statusOf(failure) !== 403 && count < 3,
  });

  return {
    userId: data?.userId,
    loaded: Boolean(data),
    /** Signed in without any Operation role, so every page would be refused. */
    noRole: statusOf(error) === 403,
    /** False while the plan leaves Operation read-only. */
    canChange: data?.canChange ?? false,
    can: (action: string) =>
      Boolean(data?.canChange && data.permissions.includes(`operation.${action}`)),
  };
};
