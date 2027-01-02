import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useSession } from '@/state/session';
import { useShareIn } from '@/state/shareIn';
import { useComposer } from './composerState';

/** What was shared from another app opens «خاطرة جديدة» with it; a visitor signs in first. */
export function OpenShared() {
  const waiting = useShareIn((s) => s.waiting);
  const signedIn = useSession((s) => Boolean(s.account));
  const navigate = useNavigate();
  useEffect(() => {
    if (!waiting || !signedIn) return;
    useShareIn.setState({ waiting: null });
    void navigate('/khawater');
    useComposer.getState().show({ shared: waiting });
  }, [waiting, signedIn, navigate]);
  return null;
}
