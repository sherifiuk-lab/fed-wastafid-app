import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/Button';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { PostCard } from './PostCard';
import { usePostDetail } from './queries';

/** One «خاطرة» on its own page (a shared link or a notification), its comments open under it. */
export function PostPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const q = usePostDetail(id);

  const back = () => {
    if (window.history.length > 1) void navigate(-1);
    else void navigate('/khawater', { replace: true });
  };

  if (!account)
    return (
      <section className="flex flex-col items-center gap-3 ps-4 pe-4 py-10 text-center">
        <h2 className="text-lg font-bold">{t('khawater.signInToSee')}</h2>
        <Button variant="primary" onClick={() => openAuth()}>
          {t('app.signIn')}
        </Button>
      </section>
    );
  const p = q.data;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center gap-2 px-2 py-1.5">
        <button
          type="button"
          onClick={back}
          aria-label={t('khawater.thread.back')}
          className="grid size-10 shrink-0 place-items-center rounded-full text-2xl hover:bg-chip"
        >
          <span aria-hidden>›</span>
        </button>
        <h1 className="text-[17px] font-bold">{t('khawater.thread.post')}</h1>
      </div>
      {q.isPending ? (
        <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : !p ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-sub">{errorText(q.error)}</p>
          <Button onClick={back}>{t('khawater.thread.back')}</Button>
        </div>
      ) : (
        <PostCard post={p} inThread />
      )}
    </div>
  );
}
