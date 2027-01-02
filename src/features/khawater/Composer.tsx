import * as Dialog from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { aiImageUrl } from '@/api/aiImage';
import {
  checkPostLimit,
  createPost,
  updatePost,
  uploadPostPhoto,
  type Visibility,
} from '@/api/posts';
import { myKhawaterAward } from '@/api/pointsSources';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace } from '@/features/follows/MemberFace';
import { useKhawaterPoints } from '@/features/points/sources';
import { cleanVideoLink, findVideoLink } from '@/lib/videoLink';
import { useSession } from '@/state/session';
import { AiPictureSheet } from './AiPictureSheet';
import { bgCss, CARD_LIMIT, randomBg } from './backgrounds';
import { LinkVideo } from './LinkVideo';
import { useComposer, type ComposerOpen } from './composerState';
import { MOODS } from './moods';
import { VIS_ICON, VISIBILITIES } from './options';
import { FeedImage } from './FeedImage';
import { PhotoProblem, preparePostPhoto, type PreparedPhoto } from './photo';
import { patchPost, postKeys } from './queries';
import { ensureSharePicture } from './sharePicture';
import { useStoryDraft } from './stories/storyDraft';
import { suggestEmoji, tidyText } from './tidy';

const MAX = 500;
const QUICK_EMOJI = ['😊', '😂', '🤍', '🙏', '🌸', '☕', '💪', '🔥', '😢', '✨'];

type Photo = PreparedPhoto & { preview: string };

/**
 * The visible part of the screen above the phone's keyboard (iOS keeps the page height and
 * slides the keyboard over it), so the tools stay right above the keys. Wide screens: none.
 */
function subscribeViewport(cb: () => void) {
  const vv = window.visualViewport;
  vv?.addEventListener('resize', cb);
  vv?.addEventListener('scroll', cb);
  window.addEventListener('resize', cb);
  return () => {
    vv?.removeEventListener('resize', cb);
    vv?.removeEventListener('scroll', cb);
    window.removeEventListener('resize', cb);
  };
}
function viewportBox(): string {
  if (window.innerWidth >= 640) return '';
  const vv = window.visualViewport;
  return vv ? `${String(Math.round(vv.height))},${String(Math.round(vv.offsetTop))}` : '';
}

/**
 * «خاطرة جديدة»: the whole screen on a phone, like the big apps' «إنشاء منشور»: ✕, the title
 * and «انشر» on top; the words (a 🎲 colour card for short ones) or one photo in the middle;
 * the tools (📷 photo, a «حالة», ✨, 🎲, 🧹, mood) and the emoji right above the keyboard.
 */
export function Composer() {
  const { t } = useTranslation();
  const open = useComposer((s) => s.open);
  const close = useComposer((s) => s.close);
  const [round, setRound] = useState(0);
  const box = useSyncExternalStore(subscribeViewport, viewportBox, () => '');
  const [h, top] = box ? box.split(',').map(Number) : [];
  const finish = () => {
    close();
    setRound((n) => n + 1);
  };
  return (
    <Dialog.Root
      open={open !== null}
      onOpenChange={(o) => {
        if (!o) finish();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fw-fade-in fixed inset-0 z-40 bg-black/45" />
        <Dialog.Content
          aria-describedby={undefined}
          // Focus the screen itself, not a field: no keyboard until the box is touched.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
          style={h ? { height: h, top } : undefined}
          className="fw-screen-in fixed inset-x-0 top-0 z-50 mx-auto flex h-dvh w-full max-w-lg flex-col overflow-hidden bg-surface text-ink outline-none sm:top-[4dvh] sm:h-auto sm:max-h-[92dvh] sm:rounded-[20px] sm:shadow-2xl"
        >
          {/* A fresh draft each time it opens. */}
          {open ? (
            <Draft
              key={`${String(round)}-${open.edit?.id ?? open.question?.id ?? open.start ?? open.shared?.link ?? open.shared?.body ?? 'new'}`}
              open={open}
              title={t(
                open.edit
                  ? 'khawater.composer.edit'
                  : open.shared
                    ? 'khawater.composer.share'
                    : 'khawater.composer.new',
              )}
              done={finish}
            />
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Draft({ open, title, done }: { open: ComposerOpen; title: string; done: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const khawaterPoints = useKhawaterPoints();
  const account = useSession((s) => s.account);
  const edit = open.edit;

  const [body, setBody] = useState(edit?.body ?? open.shared?.body ?? '');
  const [link, setLink] = useState<string | null>((edit?.link || open.shared?.link) ?? null);
  const [linkRow, setLinkRow] = useState(false);
  const [visibility, setVisibility] = useState<Visibility>(edit?.visibility ?? 'public');
  const [bg, setBg] = useState<string | null>(() =>
    edit ? edit.bg : open.start === 'colour' ? randomBg() : null,
  );
  const [mood, setMood] = useState<string | null>(edit?.mood ?? null);
  const [moodRow, setMoodRow] = useState(open.start === 'mood');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  // «✨»: a new picture, or a change to the photo already in the post.
  const [ai, setAi] = useState<'new' | 'change' | null>(null);
  const aiOn = Boolean(aiImageUrl()) && !edit;
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const storyPicker = useRef<HTMLInputElement>(null);
  const pickStory = useStoryDraft((s) => s.pick);
  // «حالة» from here: a new post only, not an edit or an answer.
  const storyOn = !edit && !open.question;

  const pickPhoto = async (file: File) => {
    setPreparing(true);
    try {
      const p = await preparePostPhoto(file);
      setPhoto({ ...p, preview: URL.createObjectURL(p.blob) });
    } catch (e) {
      toastError(e instanceof PhotoProblem ? t('khawater.photo.bad') : errorText(e));
    } finally {
      setPreparing(false);
    }
  };
  // Opened from «📷 صورة»: the photo was already picked.
  const first = useRef(open.photo);
  useEffect(() => {
    const file = first.current;
    first.current = undefined;
    if (file) void pickPhoto(file);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the sheet opens
  }, []);
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.preview);
    },
    [photo],
  );

  // Grow with the text.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(el.scrollHeight)}px`;
  }, [body, bg]);

  if (!account) return null;
  const image = photo
    ? { src: photo.preview, w: photo.width, h: photo.height }
    : edit?.image
      ? { src: edit.image, w: edit.image_w, h: edit.image_h }
      : null;
  const card = !image && !link && bg && body.length <= CARD_LIMIT ? bgCss(bg) : null;
  const suggested = suggestEmoji(body);

  /** A video link pasted among the words becomes the post's video. Not while it is still typed. */
  const write = (next: string) => {
    const found =
      !edit && !image && !link && (next.length > body.length + 5 || /\s$/.test(next))
        ? findVideoLink(next)
        : null;
    if (found) setLink(found.link);
    setBody(found ? found.rest : next);
  };
  const insert = (text: string) => {
    const el = area.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const next = (body.slice(0, start) + text + body.slice(end)).slice(0, MAX);
    setBody(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  };
  const tidy = () => {
    const next = tidyText(body);
    if (next === body) toast(t('khawater.composer.nothingToTidy'));
    else {
      setBody(next);
      toast(t('khawater.composer.tidied'));
    }
  };
  const submit = async () => {
    setBusy(true);
    try {
      if (photo && !edit) await checkPostLimit(account.phone, 'photo');
      const draft = {
        body,
        visibility,
        bg: card ? bg : null,
        mood,
        question: open.question?.id ?? null,
        link: edit ? null : link,
        image:
          photo && !edit
            ? {
                url: await uploadPostPhoto(account.phone, photo.blob),
                w: photo.width,
                h: photo.height,
              }
            : null,
      };
      if (edit) {
        const saved = await updatePost(account.phone, edit.id, draft);
        patchPost(queryClient, saved);
        // New words: a new picture for link previews (public words-only posts).
        void ensureSharePicture(account.phone, saved);
        toast(t('khawater.composer.saved'));
      } else {
        const post = await createPost(account.phone, draft);
        toast(t('khawater.composer.posted'));
        // Drawn now, so a share later shows the words, not the logo.
        void ensureSharePicture(account.phone, post);
        if (draft.visibility !== 'private')
          void myKhawaterAward(account.phone, 'post', post.id)
            .then((a) => {
              khawaterPoints('post', a);
            })
            .catch(() => undefined);
      }
      void queryClient.invalidateQueries({ queryKey: postKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['member-profile'] });
      void queryClient.invalidateQueries({ queryKey: ['home-faces'] });
      done();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const canPublish = !busy && !preparing && Boolean(body.trim() || image || link);
  const moodNow = MOODS.find((m) => m.key === mood);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line ps-1.5 pe-3 pt-[env(safe-area-inset-top)] box-content sm:pt-0">
        <Dialog.Close
          aria-label={t('common.close')}
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-chip active:bg-chip"
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            width="24"
            height="24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </Dialog.Close>
        <Dialog.Title className="min-w-0 flex-1 truncate text-center fs-17 font-extrabold">
          {title}
        </Dialog.Title>
        <button
          type="button"
          disabled={!canPublish}
          onClick={() => void submit()}
          className="h-9 min-w-[72px] shrink-0 rounded-pill bg-brand px-4 fs-15 font-extrabold text-white transition-colors active:scale-95 disabled:bg-chip disabled:text-sub"
        >
          {busy ? (
            <span
              aria-hidden
              className="mx-auto block size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
            />
          ) : null}
          <span className={busy ? 'sr-only' : undefined}>
            {edit ? t('khawater.composer.save') : t('khawater.composer.publish')}
          </span>
        </button>
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-4"
        onClick={(e) => {
          // A touch on the empty part puts the cursor in the box, like a notes app.
          if (e.target === e.currentTarget) area.current?.focus();
        }}
      >
        <div className="flex items-center gap-3">
          <MemberFace
            card={{ id: account.phone, name: account.name, avatar: account.avatar }}
            size={44}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate fs-15.5 font-extrabold">{account.name}</p>
            <div
              role="radiogroup"
              aria-label={t('khawater.whoSees')}
              className="mt-1 flex gap-1 overflow-x-auto [scrollbar-width:none]"
            >
              {VISIBILITIES.map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={visibility === v}
                  onClick={() => {
                    setVisibility(v);
                  }}
                  className={cn(
                    'h-7 shrink-0 rounded-pill border px-2.5 text-xs font-bold whitespace-nowrap transition-colors',
                    visibility === v
                      ? 'border-ink bg-primary text-on-primary'
                      : 'border-line bg-surface text-ink',
                  )}
                >
                  {VIS_ICON[v]} {t(`khawater.visibility.${v}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {open.question ? (
          <p className="mt-3 rounded-chip bg-gold-soft px-3 py-2 text-sm font-bold text-gold-ink">
            💡 {t('khawater.composer.answering', { q: open.question.body })}
          </p>
        ) : null}
        {moodNow ? (
          <p className="mt-3">
            <button
              type="button"
              onClick={() => {
                setMoodRow(true);
              }}
              className="h-8 rounded-pill bg-gold-soft px-3 fs-13 font-bold text-gold-ink"
            >
              {moodNow.emoji} {t(`khawater.moods.${moodNow.key}`)}
            </button>
          </p>
        ) : null}

        <div
          className={cn(
            'mt-3',
            card &&
              'fw-card-bg relative -mx-4 grid min-h-[300px] place-items-center px-6 py-8 transition-[background]',
          )}
          style={card ? { background: card } : undefined}
        >
          <textarea
            ref={area}
            dir="auto"
            value={body}
            maxLength={MAX}
            rows={card || image || link || linkRow ? 2 : 6}
            aria-label={t('khawater.composer.label')}
            placeholder={
              link
                ? t('khawater.link.caption')
                : image
                  ? t('khawater.photo.caption')
                  : t('khawater.composer.placeholder')
            }
            onChange={(e) => {
              write(e.target.value);
            }}
            className={cn(
              'relative block w-full resize-none bg-transparent outline-none',
              card
                ? 'text-center fs-25 leading-[1.7] font-extrabold text-white placeholder:text-white/75'
                : image || link || linkRow
                  ? 'min-h-[56px] fs-18 leading-[1.75] placeholder:text-sub'
                  : 'min-h-[160px] fs-20 leading-[1.75] placeholder:text-sub',
            )}
          />
          {card ? (
            <span
              dir="ltr"
              className="absolute bottom-2 end-3 text-xs font-bold text-white/85 tabular-nums"
            >
              {body.length} / {CARD_LIMIT}
            </span>
          ) : null}
        </div>
        {bg && !card && !image && !link ? (
          <p className="mt-2 rounded-chip bg-chip px-3 py-2 text-xs text-sub">
            {t('khawater.composer.tooLongForCard')}
          </p>
        ) : null}
        {linkRow && !link ? (
          <LinkRow
            onLink={(found) => {
              setLink(found);
              setLinkRow(false);
            }}
          />
        ) : null}
        {link ? (
          <div className="mt-2 overflow-hidden rounded-2xl border border-line">
            <LinkVideo
              link={link}
              small
              {...(edit
                ? {}
                : {
                    onRemove: () => {
                      setLink(null);
                    },
                  })}
            />
          </div>
        ) : null}
        {preparing ? (
          <p
            role="status"
            className="mt-2 flex items-center justify-center gap-2 rounded-2xl bg-chip px-3 py-10 text-sm text-sub"
          >
            <span
              aria-hidden
              className="size-4 animate-spin rounded-full border-2 border-sub/30 border-t-sub"
            />
            {t('khawater.photo.preparing')}
          </p>
        ) : image ? (
          <div className="relative mt-2 overflow-hidden rounded-2xl bg-chip">
            {/* As it will look in the feed. */}
            <FeedImage src={image.src} alt={t('khawater.photo.preview')} w={image.w} h={image.h} />
            {photo && aiOn ? (
              <button
                type="button"
                aria-label={t('khawater.ai.editButton')}
                disabled={busy}
                onClick={() => {
                  setAi('change');
                }}
                className="absolute start-3 top-3 h-9 rounded-full bg-black/60 px-3.5 text-sm font-extrabold text-white backdrop-blur-sm"
              >
                {t('khawater.ai.editShort')}
              </button>
            ) : null}
            {photo ? (
              <button
                type="button"
                aria-label={t('khawater.photo.remove')}
                onClick={() => {
                  setPhoto(null);
                }}
                className="absolute end-3 top-3 grid size-9 place-items-center rounded-full bg-black/60 text-xl text-white backdrop-blur-sm"
              >
                <span aria-hidden>×</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {moodRow ? (
          <div className="mt-4 rounded-2xl border border-line p-3">
            <p className="mb-2 text-sm font-extrabold">{t('khawater.composer.mood')}</p>
            <div
              role="radiogroup"
              aria-label={t('khawater.composer.mood')}
              className="flex flex-wrap gap-1.5"
            >
              {[null, ...MOODS.map((m) => m.key)].map((k) => (
                <button
                  key={k ?? 'none'}
                  type="button"
                  role="radio"
                  aria-checked={mood === k}
                  onClick={() => {
                    setMood(k);
                    setMoodRow(false);
                  }}
                  className={cn(
                    'h-9 rounded-pill px-3 text-sm font-bold',
                    mood === k ? 'bg-primary text-on-primary' : 'bg-chip text-ink',
                  )}
                >
                  {k
                    ? `${MOODS.find((m) => m.key === k)?.emoji ?? ''} ${t(`khawater.moods.${k}`)}`
                    : t('khawater.composer.noMood')}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <footer className="shrink-0 border-t border-line bg-surface pb-[max(6px,env(safe-area-inset-bottom))]">
        <div
          aria-label={t('khawater.composer.emoji')}
          role="group"
          className="flex gap-0.5 overflow-x-auto px-2 pt-1.5 [scrollbar-width:none]"
        >
          {[...suggested, ...QUICK_EMOJI.filter((e) => !suggested.includes(e))].map((e) => (
            <button
              key={e}
              type="button"
              aria-label={e}
              onClick={() => {
                insert(e);
              }}
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-full fs-22 active:scale-90 transition-transform',
                suggested.includes(e) ? 'bg-gold-soft' : 'hover:bg-chip',
              )}
            >
              {e}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto px-2 py-1.5 [scrollbar-width:none]">
          {!edit && !image && !link ? (
            <Tool
              label={t('khawater.link.add')}
              text={t('khawater.link.tool')}
              disabled={preparing}
              onClick={() => {
                setLinkRow((v) => !v);
              }}
              tint="#2e6f9f"
            >
              <span className="fs-15 leading-none">🔗</span>
            </Tool>
          ) : null}
          {!edit && !link ? (
            <Tool
              label={t('khawater.photo.add')}
              text={t('khawater.composer.toolPhoto')}
              disabled={preparing}
              onClick={() => picker.current?.click()}
              tint="#1b8a3c"
            >
              <PhotoIcon />
            </Tool>
          ) : null}
          {storyOn && !link ? (
            <Tool
              label={t('khawater.composer.story')}
              text={t('khawater.composer.toolStory')}
              onClick={() => storyPicker.current?.click()}
              tint="#008069"
            >
              <StoryIcon />
            </Tool>
          ) : null}
          {aiOn && !link ? (
            <Tool
              label={t('khawater.ai.button')}
              text={t('khawater.composer.toolAi')}
              disabled={preparing}
              onClick={() => {
                setAi(photo ? 'change' : 'new');
              }}
              tint="#b07d00"
            >
              <span className="fs-19 leading-none">✨</span>
            </Tool>
          ) : null}
          {!image && !link ? (
            <>
              <Tool
                label={t('khawater.composer.dice')}
                text={t('khawater.composer.toolColour')}
                onClick={() => {
                  setBg(randomBg());
                }}
                tint="#6c4ab6"
              >
                <span className="fs-19 leading-none">🎲</span>
              </Tool>
              <button
                type="button"
                aria-pressed={!bg}
                aria-label={t('khawater.composer.plain')}
                onClick={() => {
                  setBg(null);
                }}
                className={cn(
                  'grid h-10 w-11 shrink-0 place-items-center rounded-full border-2 text-sm font-extrabold transition-colors',
                  !bg ? 'border-ink bg-primary text-on-primary' : 'border-line bg-surface',
                )}
              >
                Aa
              </button>
            </>
          ) : null}
          <button
            type="button"
            aria-expanded={moodRow}
            onClick={() => {
              setMoodRow((v) => !v);
            }}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-chip ps-2.5 pe-3.5 fs-13.5 font-bold hover:bg-chip-hover"
          >
            <span aria-hidden className="fs-18 leading-none">
              {moodNow?.emoji ?? '😊'}
            </span>
            {moodNow ? t(`khawater.moods.${moodNow.key}`) : t('khawater.composer.mood')}
          </button>
          <button
            type="button"
            onClick={tidy}
            className="h-10 shrink-0 rounded-full bg-read-soft px-3.5 fs-13.5 font-extrabold text-read"
          >
            {t('khawater.composer.tidy')}
          </button>
          <span dir="ltr" className="ms-auto shrink-0 ps-2 text-xs text-sub tabular-nums">
            {body.length}/{MAX}
          </span>
        </div>
        <input
          ref={picker}
          type="file"
          accept="image/*"
          tabIndex={-1}
          aria-hidden
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void pickPhoto(file);
          }}
        />
        {storyOn ? (
          <input
            ref={storyPicker}
            type="file"
            accept="image/*,video/*"
            tabIndex={-1}
            aria-hidden
            className="hidden"
            data-testid="composer-story-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              // The writing box gives way to «حالة جديدة».
              done();
              pickStory(file);
            }}
          />
        ) : null}
      </footer>

      {aiOn ? (
        <AiPictureSheet
          open={ai !== null}
          base={ai === 'change' ? (photo?.blob ?? null) : null}
          startWords={body}
          onClose={() => {
            setAi(null);
          }}
          onPicture={(file) => {
            setAi(null);
            void pickPhoto(file);
          }}
        />
      ) : null}
    </>
  );
}

/** «🔗 لينك»: where a video's address is pasted. */
function LinkRow({ onLink }: { onLink: (link: string) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const bad = value.trim().length > 11 && !cleanVideoLink(findVideoLink(value)?.link ?? value);
  return (
    <div className="mt-3 rounded-2xl border border-line p-3">
      <label className="block text-sm font-extrabold" htmlFor="fw-video-link">
        {t('khawater.link.label')}
      </label>
      <input
        id="fw-video-link"
        type="url"
        inputMode="url"
        dir="ltr"
        autoFocus
        autoComplete="off"
        value={value}
        placeholder="https://"
        aria-describedby="fw-video-link-hint"
        aria-invalid={bad}
        onChange={(e) => {
          const next = e.target.value;
          const pasted = next.length > value.length + 5;
          setValue(next);
          // Pasted whole: no button to press. Typed by hand: Enter.
          const found = pasted ? findVideoLink(next) : null;
          if (found) onLink(found.link);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          const found = findVideoLink(value);
          if (found) onLink(found.link);
        }}
        className="mt-2 h-11 w-full rounded-chip bg-chip px-3 fs-16 outline-none focus-visible:outline-2 focus-visible:outline-brand"
      />
      <p
        id="fw-video-link-hint"
        role={bad ? 'alert' : undefined}
        className={cn('mt-2 text-xs leading-relaxed', bad ? 'font-bold text-danger' : 'text-sub')}
      >
        {t(bad ? 'khawater.link.bad' : 'khawater.link.hint')}
      </p>
    </div>
  );
}

/** A tool in the bar above the keyboard: a coloured icon and a short word. */
function Tool({
  label,
  text,
  tint,
  disabled,
  onClick,
  children,
}: {
  label: string;
  text: string;
  tint: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-chip ps-2 pe-3.5 fs-13.5 font-bold transition-transform hover:bg-chip-hover active:scale-95 disabled:opacity-50"
    >
      <span
        aria-hidden
        className="grid size-7 place-items-center rounded-full text-white"
        style={{ background: tint }}
      >
        {children}
      </span>
      <span aria-hidden>{text}</span>
    </button>
  );
}

function PhotoIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <rect x="3" y="4.5" width="18" height="15" rx="3" />
      <circle cx="9" cy="10" r="1.8" fill="currentColor" stroke="none" />
      <path d="m4 17.5 5-5 4 4 2.5-2.5 4.5 4.5" />
    </svg>
  );
}

function StoryIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    >
      <path d="M12 3a9 9 0 1 1-8.2 5.3" strokeDasharray="3.2 2.6" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}
