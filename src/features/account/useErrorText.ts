import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';

/** Turns any thrown value into text for the user. */
export function useErrorText() {
  const { t } = useTranslation();
  return useCallback(
    (error: unknown): string => {
      if (error instanceof ApiError) {
        if (error.kind === 'network') return t('errors.network');
        if (error.kind === 'session-expired') return t('errors.sessionExpired');
        return error.message || t('errors.generic');
      }
      return t('errors.generic');
    },
    [t],
  );
}
