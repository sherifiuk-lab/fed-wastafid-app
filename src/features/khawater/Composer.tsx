import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiImageUrl } from '@/api/aiImage';
import { createPost, updatePost, uploadPostPhoto, type Visibility } from '@/api/posts';
import { myKhawaterAward } from '@/api/pointsSources';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace } from '@/features/follows/MemberFace';
import { useKhawaterPoints } from '@/features/points/sources';
import { useSession } from '@/state/session';
import { AiPictureSheet } from './AiPictureSheet';
import { bgCss, CARD_LIMIT, randomBg } from './backgrounds';
import { useComposer, type ComposerOpen } from './composerState';
import { MOODS } from './moods';
import { VIS_ICON, VISIBILITIES } from './options';
import { clampRatio, PhotoProblem, preparePostPhoto, type PreparedPhoto } from './photo';
import { patchPost, postKeys } from './queries';
import { suggestEmoji, tidyText } from './tidy';

const MAX = 500;
const QUICK_EMOJI = ['😊', '😂', '🤍', '🙏', '🌸', '☕', '💪', '🔥', '😢', '✨'];

type Photo = PreparedPhoto & { preview: string };

/**
 * «خاطرة جديدة»: words, a full-width 🎲 colour card for short posts, or one photo with
 * optional words; 🧹 and emoji.
 */
export function Composer() {
  const { t } = useTranslation();
  const open = useComposer((s) => s.open);
  const close = useComposer((s) => s.close);
  const [round, setRound] = useState(0);
  return (
    <Sheet
      open={open !== null}
      onOpenChange={(o) => {
        if (!o) {
          close();
          setRound((n) => n + 1);
        }
      }}
      title={open?.edit ? t('khawater.composer.edit') : t('khawater.composer.new')}
    >
      {/* A fresh draft each time the sheet opens. */}
      {open ? (
        <Draft
          key={`${String(round)}-${open.edit?.id ?? open.question?.id ?? open.start ?? 'new'}`}
          open={open}
          done={() => {
            close();
            setRound((n) => n + 1);
          }}
        />
      ) : null}
    </Sheet>
  );
}

function Draft({ open, done }: { open: ComposerOpen; done: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const khawaterPoints = useKhawaterPoints();
  const account = useSession((s) => s.account);
  const edit = open.edit;

  const [body, setBody] = useState(edit?.body ?? '');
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
  const card = !image && bg && body.length <= CARD_LIMIT ? bgCss(bg) : null;
  const suggested = suggestEmoji(body);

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
      const draft = {
        body,
        visibility,
        bg: card ? bg : null,
        mood,
        question: open.question?.id ?? null,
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
        patchPost(queryClient, await updatePost(account.phone, edit.id, draft));
        toast(t('khawater.composer.saved'));
      } else {
        const post = await createPost(account.phone, draft);
        toast(t('khawater.composer.posted'));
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

  return (
    <div className="flex flex-col pb-2">
      <div className="flex items-center gap-3">
        <MemberFace
          card={{ id: account.phone, name: account.name, avatar: account.avatar }}
          size={44}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-extrabold">{account.name}</p>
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
                  'h-8 shrink-0 rounded-pill px-3 text-xs font-bold whitespace-nowrap',
                  visibility === v ? 'bg-ink text-on-ink' : 'bg-chip text-ink',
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

      <div
        className={cn(
          'mt-3',
          card && 'fw-card-bg relative -mx-4 grid min-h-[260px] place-items-center px-6 py-8',
        )}
        style={card ? { background: card } : undefined}
      >
        <textarea
          ref={area}
          dir="auto"
          value={body}
          maxLength={MAX}
          rows={card ? 2 : image ? 2 : 5}
          aria-label={t('khawater.composer.label')}
          placeholder={image ? t('khawater.photo.caption') : t('khawater.composer.placeholder')}
          onChange={(e) => {
            setBody(e.target.value);
          }}
          className={cn(
            'relative block w-full resize-none bg-transparent outline-none',
            card
              ? 'text-center text-[24px] leading-[1.7] font-extrabold text-white placeholder:text-white/70'
              : image
                ? 'min-h-[64px] text-[18px] leading-[1.8] placeholder:text-sub'
                : 'min-h-[140px] text-[18px] leading-[1.8] placeholder:text-sub',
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
      {bg && !card && !image ? (
        <p className="mt-2 rounded-chip bg-chip px-3 py-2 text-xs text-sub">
          {t('khawater.composer.tooLongForCard')}
        </p>
      ) : null}
      {preparing ? (
        <p
          role="status"
          className="mt-2 rounded-chip bg-chip px-3 py-6 text-center text-sm text-sub"
        >
          {t('khawater.photo.preparing')}
        </p>
      ) : image ? (
        <div
          className="relative -mx-4 mt-2 overflow-hidden bg-chip"
          style={{ aspectRatio: clampRatio(image.w, image.h) }}
        >
          <img
            src={image.src}
            alt={t('khawater.photo.preview')}
            className="size-full object-cover"
          />
          {photo && aiOn ? (
            <button
              type="button"
              aria-label={t('khawater.ai.editButton')}
              disabled={busy}
              onClick={() => {
                setAi('change');
              }}
              className="absolute start-3 top-3 h-10 rounded-full bg-black/60 px-3.5 text-sm font-extrabold text-white"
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
              className="absolute end-3 top-3 grid size-10 place-items-center rounded-full bg-black/60 text-2xl text-white"
            >
              <span aria-hidden>×</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto border-y border-line px-4 py-2.5 [scrollbar-width:none]">
        <button
          type="button"
          onClick={tidy}
          className="h-10 shrink-0 rounded-pill bg-read-soft px-3.5 text-sm font-extrabold text-read"
        >
          {t('khawater.composer.tidy')}
        </button>
        {!edit ? (
          <button
            type="button"
            aria-label={t('khawater.photo.add')}
            disabled={preparing}
            onClick={() => picker.current?.click()}
            className="fw-press grid size-10 shrink-0 place-items-center rounded-chip border border-line bg-surface text-xl shadow-sm disabled:opacity-50"
          >
            📷
          </button>
        ) : null}
        {aiOn ? (
          <button
            type="button"
            aria-label={t('khawater.ai.button')}
            disabled={preparing}
            onClick={() => {
              setAi(photo ? 'change' : 'new');
            }}
            className="fw-press grid size-10 shrink-0 place-items-center rounded-chip border border-[#e0b100]/60 bg-gold-soft text-xl shadow-sm disabled:opacity-50"
          >
            ✨
          </button>
        ) : null}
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
        {!image ? (
          <>
            <button
              type="button"
              aria-label={t('khawater.composer.dice')}
              onClick={() => {
                setBg(randomBg());
              }}
              className="fw-press grid size-10 shrink-0 place-items-center rounded-chip border border-line bg-surface text-xl shadow-sm"
            >
              🎲
            </button>
            <button
              type="button"
              aria-pressed={!bg}
              aria-label={t('khawater.composer.plain')}
              onClick={() => {
                setBg(null);
              }}
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-chip border-2 bg-surface text-sm font-extrabold',
                !bg ? 'border-ink' : 'border-line',
              )}
            >
              Aa
            </button>
          </>
        ) : null}
      </div>

      <div
        aria-label={t('khawater.composer.emoji')}
        role="group"
        className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-3 py-1.5 [scrollbar-width:none]"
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
              'grid size-10 shrink-0 place-items-center rounded-chip text-[22px]',
              suggested.includes(e) ? 'bg-gold-soft' : 'hover:bg-chip',
            )}
          >
            {e}
          </button>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={moodRow}
          onClick={() => {
            setMoodRow((v) => !v);
          }}
          className="h-9 rounded-pill bg-chip px-3.5 text-sm font-bold"
        >
          {mood
            ? `${MOODS.find((m) => m.key === mood)?.emoji ?? ''} ${t(`khawater.moods.${mood}` as 'khawater.moods.happy')}`
            : t('khawater.composer.mood')}
        </button>
        <span dir="ltr" className="text-xs text-sub tabular-nums">
          {body.length} / {MAX}
        </span>
      </div>
      {moodRow ? (
        <div
          role="radiogroup"
          aria-label={t('khawater.composer.mood')}
          className="mt-2 flex flex-wrap gap-1.5"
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
                mood === k ? 'bg-ink text-on-ink' : 'bg-chip text-ink',
              )}
            >
              {k
                ? `${MOODS.find((m) => m.key === k)?.emoji ?? ''} ${t(`khawater.moods.${k}`)}`
                : t('khawater.composer.noMood')}
            </button>
          ))}
        </div>
      ) : null}

      <button
        type="button"
        disabled={busy || preparing || (!body.trim() && !image)}
        onClick={() => void submit()}
        className="mt-4 h-12 rounded-pill bg-brand text-base font-extrabold text-white disabled:opacity-50"
      >
        {edit ? t('khawater.composer.save') : t('khawater.composer.publish')}
      </button>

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
    </div>
  );
}
