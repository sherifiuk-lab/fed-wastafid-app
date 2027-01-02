import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';

/** Runs an admin write, shows the result, and refreshes every admin query. */
export function useAdminMutation<TArgs>(
  fn: (args: TArgs) => Promise<unknown>,
  success?: string | ((args: TArgs) => string),
) {
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_data, args) => {
      // Admin data plus the public views it changes (ads strip, rewards, draws, «خواطر»).
      for (const key of [
        'admin',
        'ads',
        'rewards',
        'draws',
        'cash-prizes',
        'ad-categories',
        'posts',
        'stories',
        'sounds',
      ])
        void queryClient.invalidateQueries({ queryKey: [key] });
      if (success) toast(typeof success === 'function' ? success(args) : success);
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
}
