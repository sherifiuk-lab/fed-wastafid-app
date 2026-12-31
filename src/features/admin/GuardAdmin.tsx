import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addBadWords,
  getGuard,
  removeBadWord,
  setGuard,
  tryBadWord,
  type Guard,
} from '@/api/guard';
import { mediaGuard } from '@/api/media';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { TextField } from '@/components/ui/Field';
import { toast } from '@/components/ui/toast';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { useAdminMutation } from './useAdminMutation';

const BOX = 'flex flex-col gap-3 border-b border-line ps-4 pe-4 py-4';

function Toggle({
  what,
  on,
  children,
}: {
  what: 'words' | 'media';
  on: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const set = useAdminMutation((v: boolean) => setGuard(what, v), t('admin.saved'));
  const label = t(`admin.khawater.guard.${what}On`);
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[15px] font-bold">{label}</p>
        <p className="text-sm text-sub">{t(`admin.khawater.guard.${what}OnHint`)}</p>
        {children}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={set.isPending}
        onClick={() => {
          set.mutate(!on);
        }}
        className={cn(
          'h-10 shrink-0 rounded-pill px-4 text-sm font-extrabold',
          on ? 'bg-brand text-white' : 'bg-chip',
        )}
      >
        {t(on ? 'admin.live.on' : 'admin.live.off')}
      </button>
    </div>
  );
}

function Working() {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['media-guard'],
    queryFn: mediaGuard,
    retry: false,
    staleTime: 300_000,
  });
  if (q.isPending) return null;
  return (
    <p role="status" className={cn('mt-1 text-sm font-bold', !q.data && 'text-danger')}>
      {t(q.data ? 'admin.khawater.guard.working' : 'admin.khawater.guard.notWorking')}
    </p>
  );
}

function AddWords() {
  const { t } = useTranslation();
  const id = useId();
  const [text, setText] = useState('');
  const add = useAdminMutation(async (words: string) => {
    const n = await addBadWords(words);
    setText('');
    toast(
      n > 0
        ? t('admin.khawater.guard.added', { n: formatCount(n) })
        : t('admin.khawater.guard.addedNone'),
    );
  });
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate(text);
      }}
    >
      <label htmlFor={id} className="text-sm font-semibold text-sub">
        {t('admin.khawater.guard.add')}
      </label>
      <textarea
        id={id}
        dir="auto"
        rows={3}
        value={text}
        placeholder={t('admin.khawater.guard.addPlaceholder')}
        onChange={(e) => {
          setText(e.target.value);
        }}
        className="w-full rounded-chip border border-line bg-surface p-3 text-[16px] outline-none placeholder:text-sub focus:border-ink"
      />
      <p className="text-xs text-sub">{t('admin.khawater.guard.starHint')}</p>
      <Button type="submit" variant="primary" disabled={!text.trim() || add.isPending}>
        {t('admin.khawater.guard.addButton')}
      </Button>
    </form>
  );
}

function TryWords() {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [said, setSaid] = useState<{ word: string | null } | null>(null);
  const ask = useAdminMutation(async (x: string) => {
    setSaid({ word: await tryBadWord(x) });
  });
  return (
    <form
      className={BOX}
      onSubmit={(e) => {
        e.preventDefault();
        ask.mutate(text);
      }}
    >
      <TextField
        label={t('admin.khawater.guard.try')}
        placeholder={t('admin.khawater.guard.tryPlaceholder')}
        dir="auto"
        maxLength={1000}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaid(null);
        }}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={!text.trim() || ask.isPending}>
          {t('admin.khawater.guard.tryButton')}
        </Button>
        <p role="status" className={cn('text-sm font-bold', said?.word && 'text-danger')}>
          {!said
            ? ''
            : said.word
              ? t('admin.khawater.guard.tryBad', { word: said.word })
              : t('admin.khawater.guard.tryOk')}
        </p>
      </div>
    </form>
  );
}

function Words({ words }: { words: string[] }) {
  const { t } = useTranslation();
  const [find, setFind] = useState('');
  const [gone, setGone] = useState<string | null>(null);
  const remove = useAdminMutation(async (word: string) => {
    await removeBadWord(word);
    setGone(word);
  });
  const back = useAdminMutation(async (word: string) => {
    await addBadWords(word);
    setGone(null);
  });
  const shown = words.filter((w) => w.includes(find.trim().toLowerCase()));
  return (
    <section aria-label={t('admin.khawater.guard.words', { n: '' })} className={BOX}>
      <h3 className="text-[15px] font-bold">
        {t('admin.khawater.guard.words', { n: formatCount(words.length) })}
      </h3>
      <AddWords />
      <TextField
        label={t('admin.khawater.guard.find')}
        dir="auto"
        value={find}
        onChange={(e) => {
          setFind(e.target.value);
        }}
      />
      {gone ? (
        <p role="status" className="flex items-center gap-3 text-sm font-bold">
          {t('admin.khawater.guard.removed', { word: gone })}
          <button
            type="button"
            disabled={back.isPending}
            onClick={() => {
              back.mutate(gone);
            }}
            className="h-9 rounded-pill bg-chip px-3"
          >
            {t('admin.khawater.guard.undo')}
          </button>
        </p>
      ) : null}
      {shown.length === 0 ? (
        <p className="text-sm text-sub">{t('admin.khawater.guard.noWords')}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {shown.map((w) => (
            <li key={w} className="flex items-center rounded-pill bg-chip ps-3 text-sm font-bold">
              <bdi>{w}</bdi>
              <button
                type="button"
                aria-label={t('admin.khawater.guard.remove', { word: w })}
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate(w);
                }}
                className="grid size-9 place-items-center text-base text-sub"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Refused({ list }: { list: Guard['refused'] }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('admin.khawater.guard.refused')} className="ps-4 pe-4 py-4">
      <h3 className="text-[15px] font-bold">{t('admin.khawater.guard.refused')}</h3>
      {list.length === 0 ? (
        <p className="mt-2 text-sm text-sub">{t('admin.khawater.guard.refusedNone')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0">
                <b>{r.name}</b> <bdi dir="ltr">{r.phone}</bdi>
              </span>
              <span className="shrink-0 text-sub">
                {t(`admin.khawater.guard.kinds.${r.kind}`)} · {relativeTime(r.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** «🛡️ الحماية»: forbidden words, the check on pictures and broadcasts, and who was refused. */
export function GuardAdmin() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'guard'], queryFn: getGuard });
  if (!q.data) return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  return (
    <div>
      <div className={BOX}>
        <Toggle what="words" on={q.data.words_on} />
        <Toggle what="media" on={q.data.media_on}>
          {q.data.media_on ? <Working /> : null}
        </Toggle>
      </div>
      <TryWords />
      <Words words={q.data.words} />
      <Refused list={q.data.refused} />
    </div>
  );
}
