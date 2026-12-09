import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { bgCss } from './backgrounds';

const LONG = 280;

/** A colour card from edge to edge, or the text with a soft quote mark and «اقرا أكتر». */
export function PostBody({
  post,
  full = false,
  inLink = false,
}: {
  post: Post;
  full?: boolean;
  /** Inside the link to the post: «اقرا أكتر» is plain text (the whole card opens it). */
  inLink?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(full);
  const css = bgCss(post.bg);
  if (css)
    return (
      <div
        className="fw-card-bg relative mt-3 grid min-h-[240px] place-items-center overflow-hidden px-6 py-8 text-center text-[24px] leading-[1.7] font-extrabold break-words whitespace-pre-line text-white"
        style={{ background: css }}
        dir="auto"
      >
        <p className="relative">{post.body}</p>
      </div>
    );
  const long = post.body.length > LONG && !open;
  return (
    <div className="relative px-4 pt-3">
      <span
        aria-hidden
        className="pointer-events-none absolute -top-1 start-2 font-serif text-[56px] leading-none text-brand opacity-15"
      >
        ”
      </span>
      <p dir="auto" className="relative text-[17px] leading-[1.85] break-words whitespace-pre-line">
        {long ? `${post.body.slice(0, LONG).trimEnd()}… ` : post.body}
        {long && inLink ? <span className="font-bold text-brand">{t('khawater.more')}</span> : null}
        {long && !inLink ? (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
            className="font-bold text-brand"
          >
            {t('khawater.more')}
          </button>
        ) : null}
      </p>
    </div>
  );
}
