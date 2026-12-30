import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Ad } from '@/api/home';
import { EyeIcon } from '@/components/icons';
import { linkKind, safeLink, youTubeThumb } from '@/lib/ads';
import { Avatar } from '@/components/ui/Avatar';
import { formatCompact } from '@/lib/format';

/** Who published the ad (photo, name, governorate) and how many times it was seen. */
export function AdvertiserLine({ ad, views }: { ad: Ad; views: number }) {
  const { t } = useTranslation();
  const who = ad.advertiser;
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-sub">
      {who ? (
        <Avatar name={who.name} seed={who.name} src={who.avatar || undefined} size={24} />
      ) : (
        <img src="icon-192.png" alt="" width={24} height={24} className="size-6 rounded-full" />
      )}
      <span className="min-w-0 truncate">
        {who?.id ? (
          <Link
            to={`/advertiser/${who.id}`}
            className="font-semibold text-ink underline-offset-2 hover:underline"
          >
            {who.name}
          </Link>
        ) : (
          <span className="font-semibold text-ink">{who ? who.name : t('app.name')}</span>
        )}
        {who?.governorate ? ` · ${who.governorate}` : ''}
      </span>
      <span
        className="ms-auto inline-flex shrink-0 items-center gap-1 tabular-nums"
        aria-label={t('home.ads.viewsLabel', { count: views })}
      >
        <EyeIcon aria-hidden />
        {t('home.ads.views', { formatted: formatCompact(views) })}
      </span>
    </div>
  );
}

/** One line; «المزيد» opens the rest (and «أقل» closes it). */
export function Description({ text }: { text: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const measure = useCallback((el: HTMLParagraphElement | null) => {
    if (el) setLong(el.scrollWidth > el.clientWidth + 1 || /\n/.test(el.textContent));
  }, []);
  const body = text.trim();
  if (!body) return null;
  return (
    <div className="flex items-baseline gap-1 text-sm text-sub">
      <p
        ref={open ? undefined : measure}
        className={open ? 'min-w-0 flex-1 whitespace-pre-line' : 'min-w-0 flex-1 truncate'}
      >
        {open ? body : body.replace(/\s*\n+\s*/g, ' ')}
      </p>
      {long || open ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen((o) => !o);
          }}
          className="relative shrink-0 font-semibold text-ink after:absolute after:-inset-2 after:content-['']"
        >
          {open ? t('home.ads.less') : t('home.ads.more')}
        </button>
      ) : null}
    </div>
  );
}

/** A social page we can't play here (or a picture that didn't load): a card that opens it. */
export function LinkCard({
  url,
  title,
  image = null,
}: {
  url: string;
  title: string;
  /** Still picture behind the card (a YouTube video that can't play here). */
  image?: string | null;
}) {
  const { t } = useTranslation();
  const target = safeLink(url);
  const site = t(`home.ads.link.${linkKind(url)}`);
  const body = (
    <span className="relative flex max-w-[85%] flex-col items-center gap-3 text-center text-white">
      <span className="line-clamp-2 text-lg font-bold">
        {title || t('home.ads.linkCard', { site })}
      </span>
      {target ? (
        <span className="rounded-pill bg-white px-4 py-2 text-sm font-semibold text-stage">
          {t('home.ads.openOn', { site })}
        </span>
      ) : null}
    </span>
  );
  const box =
    'relative grid size-full place-items-center bg-gradient-to-br from-neutral-800 to-black';
  const inside = (
    <>
      {image ? (
        <img
          src={image}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover opacity-40"
        />
      ) : null}
      {body}
    </>
  );
  return target ? (
    <a href={target} target="_blank" rel="noopener noreferrer" className={box}>
      {inside}
    </a>
  ) : (
    <div className={box}>{inside}</div>
  );
}

/** Still picture shown instead of a player while the slide is far from the current one. */
export function Poster({ ad, title }: { ad: Ad; title: string }) {
  const thumb = youTubeThumb(ad.url);
  return thumb ? (
    <img src={thumb} alt="" className="size-full object-cover" loading="lazy" />
  ) : (
    <LinkCard url={ad.url} title={title} />
  );
}
