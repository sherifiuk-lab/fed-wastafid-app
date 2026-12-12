import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { HomeFace } from '@/api/home';
import { cn } from '@/components/ui/cn';
import { MemberFace } from '@/features/follows/MemberFace';
import { useHomeFaces } from './queries';

const SIZE = 44;
/** 12 online + 50 from «خواطر» (the server caps both). */
const MAX = 62;

/** Small corner mark: ✍ wrote a «خاطرة», 💬 commented, ❤️ reacted (online has the green dot). */
const MARK: Partial<Record<HomeFace['kind'], { text: string; className: string }>> = {
  admin: { text: '✍', className: 'bg-brand text-white' },
  author: { text: '✍', className: 'bg-gold text-on-gold' },
  comment: { text: '💬', className: 'bg-surface' },
  react: { text: '❤️', className: 'bg-surface' },
};

function Face({ face }: { face: HomeFace }) {
  const { t } = useTranslation();
  const isPost = Boolean(face.post) && (face.kind === 'admin' || face.kind === 'author');
  const name = face.kind === 'admin' ? t('home.faces.admin') : face.name;
  const mark = MARK[face.kind];
  const label =
    face.kind === 'online'
      ? t('home.faces.online', { name })
      : isPost
        ? t('home.faces.post', { name })
        : face.kind === 'comment'
          ? t('home.faces.comment', { name })
          : t('home.faces.react', { name });

  return (
    <li className="shrink-0">
      <Link
        to={isPost ? `/khawater/${face.post ?? ''}` : `/u/${face.id}`}
        aria-label={label}
        className="flex w-[52px] flex-col items-center gap-0.5"
      >
        <span
          className={cn(
            'relative inline-flex rounded-full',
            isPost && 'p-0.5',
            face.kind === 'admin' && 'bg-brand',
            face.kind === 'author' &&
              'bg-[conic-gradient(var(--color-gold),var(--color-wheel-3),var(--color-wheel-8),var(--color-gold))]',
          )}
        >
          <span className={cn('inline-flex rounded-full', isPost && 'bg-surface p-0.5')}>
            {face.kind === 'admin' ? (
              <img
                src="icon-192.png"
                alt=""
                width={SIZE - 8}
                height={SIZE - 8}
                className="rounded-full object-cover"
                style={{ width: SIZE - 8, height: SIZE - 8 }}
              />
            ) : (
              <MemberFace
                card={face}
                size={isPost ? SIZE - 8 : SIZE}
                online={face.kind === 'online' || face.online}
              />
            )}
          </span>
          {mark ? (
            <span
              aria-hidden
              className={cn(
                'absolute -start-1 -bottom-0.5 grid size-[18px] place-items-center rounded-full border-2 border-surface text-[9px] leading-none',
                mark.className,
              )}
            >
              {mark.text}
            </span>
          ) : null}
        </span>
        <span className="max-w-full truncate text-xs">{name}</span>
      </Link>
    </li>
  );
}

/**
 * Above the ads, where the personal stats were (they moved into «شجرتك»): who is online now,
 * then up to 50 from «خواطر», side by side. Tap a member for their page, a خاطرة to open it.
 */
export function FacesStrip() {
  const { t } = useTranslation();
  const faces = useHomeFaces();
  const list = (faces.data ?? []).slice(0, MAX);

  if (faces.isPending) return <div className="mt-2 h-[73px]" aria-hidden />;
  if (!list.length) return null;

  return (
    <ul
      aria-label={t('home.faces.label')}
      className="-me-4 mt-2 flex h-[73px] items-center gap-2.5 overflow-x-auto pe-4 [scrollbar-width:none]"
    >
      {list.map((face) => (
        <Face key={`${face.kind}-${face.id}`} face={face} />
      ))}
    </ul>
  );
}
