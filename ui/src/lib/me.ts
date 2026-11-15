import { useQuery } from '@tanstack/react-query';
import { orpc } from '../orpc.ts';

/** The signed-in member. The API decides; this only hides what would be refused. */
export const useMe = () => {
  const { data } = useQuery({ ...orpc.settings.me.queryOptions(), staleTime: 5 * 60_000 });

  return {
    userId: data?.userId,
    loaded: Boolean(data),
    /** False while the plan leaves Operation read-only. */
    canChange: data?.canChange ?? false,
    can: (action: string) =>
      Boolean(data?.canChange && data.permissions.includes(`operation.${action}`)),
  };
};
