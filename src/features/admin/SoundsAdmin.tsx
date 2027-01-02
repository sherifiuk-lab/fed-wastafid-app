import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addSound,
  deleteSound,
  getAdminSounds,
  hideSound,
  SOUND_CATEGORIES,
  type AdminSound,
  type SoundCategory,
} from '@/api/sounds';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { SelectField, TextField } from '@/components/ui/Field';
import { toastError } from '@/components/ui/toast';
import { clock } from '@/lib/wheel';
import { useAdminMutation } from './useAdminMutation';

const MAX_BYTES = 15 * 1024 * 1024;

/** How long a sound file lasts, or null when this browser can't play it. */
function soundLength(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const done = (ms: number | null) => {
      URL.revokeObjectURL(url);
      resolve(ms);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => {
      done(Number.isFinite(a.duration) && a.duration >= 1 ? a.duration * 1000 : null);
    };
    a.onerror = () => {
      done(null);
    };
    a.src = url;
  });
}

/** «🎵 المقاطع»: the sounds members may put on a video; the owner adds what they have the rights to. */
export function SoundsAdmin() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'sounds'], queryFn: getAdminSounds });
  const [going, setGoing] = useState<AdminSound | null>(null);
  const hide = useAdminMutation(
    ({ id, on }: { id: string; on: boolean }) => hideSound(id, on),
    ({ on }) => t(on ? 'admin.khawater.sounds.hiddenDone' : 'admin.khawater.sounds.shownDone'),
  );
  const remove = useAdminMutation(deleteSound, t('admin.khawater.sounds.deleted'));
  return (
    <section aria-label={t('admin.khawater.sounds.title')}>
      <AddSound />
      <h3 className="border-y border-line bg-chip ps-4 pe-4 py-2 text-sm font-bold">
        {t('admin.khawater.sounds.list')} ({q.data?.length ?? 0})
      </h3>
      {q.data?.length === 0 ? (
        <p className="py-6 text-center text-sm text-sub">{t('admin.khawater.sounds.none')}</p>
      ) : null}
      <ul className="divide-y divide-line">
        {q.data?.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 ps-4 pe-4 py-3">
            <p className="text-sm font-bold" dir="auto">
              {s.title}
              {s.hidden ? (
                <span className="text-danger"> · {t('admin.khawater.sounds.hidden')}</span>
              ) : null}
            </p>
            <p className="text-xs text-sub">
              {[
                s.artist,
                t(`khawater.editor.kinds.${s.category}`),
                clock(s.duration_ms / 1000),
                s.builtin ? t('admin.khawater.sounds.builtin') : '',
                s.credit,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <audio
              controls
              preload="none"
              src={s.url}
              aria-label={s.title}
              className="h-10 w-full"
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={hide.isPending}
                onClick={() => {
                  hide.mutate({ id: s.id, on: !s.hidden });
                }}
              >
                {t(s.hidden ? 'admin.khawater.sounds.show' : 'admin.khawater.sounds.hide')}
              </Button>
              {s.builtin ? null : (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    setGoing(s);
                  }}
                >
                  {t('admin.khawater.sounds.delete')}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ConfirmSheet
        open={going !== null}
        danger
        title={t('admin.khawater.sounds.deleteTitle')}
        body={t('admin.khawater.sounds.deleteText')}
        confirmLabel={t('admin.khawater.sounds.delete')}
        busy={remove.isPending}
        onClose={() => {
          setGoing(null);
        }}
        onConfirm={() => {
          if (going)
            remove.mutate(going.id, {
              onSuccess: () => {
                setGoing(null);
              },
            });
        }}
      />
    </section>
  );
}

const EMPTY = { title: '', artist: '', credit: '' };

function AddSound() {
  const { t } = useTranslation();
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ file: File; ms: number } | null>(null);
  const [v, setV] = useState(EMPTY);
  const [category, setCategory] = useState<SoundCategory>('dua');
  const [rights, setRights] = useState(false);
  const add = useAdminMutation(addSound, t('admin.khawater.sounds.added'));
  const pick = async (f: File) => {
    const ok = /\.(mp3|m4a)$/i.test(f.name);
    if (ok && f.size > MAX_BYTES) {
      toastError(t('admin.khawater.sounds.tooBig'));
      return;
    }
    const ms = ok ? await soundLength(f) : null;
    if (ms === null || ms > 1_200_000) {
      toastError(t('admin.khawater.sounds.badFile'));
      return;
    }
    setFile({ file: f, ms });
    setV((x) => (x.title ? x : { ...x, title: f.name.replace(/\.[^.]+$/, '').slice(0, 80) }));
  };
  const field = (k: keyof typeof EMPTY, label: string, max: number, hint?: string) => (
    <TextField
      label={label}
      hint={hint}
      maxLength={max}
      value={v[k]}
      onChange={(e) => {
        setV({ ...v, [k]: e.target.value });
      }}
    />
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-3 ps-4 pe-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file || !rights || !v.title.trim()) return;
        add.mutate(
          { ...v, category, file: file.file, durationMs: file.ms },
          {
            onSuccess: () => {
              setFile(null);
              setV(EMPTY);
              setRights(false);
            },
          },
        );
      }}
    >
      <p className="text-sm text-sub">{t('admin.khawater.sounds.hint')}</p>
      <div className="flex items-center gap-3">
        <Button onClick={() => picker.current?.click()}>{t('admin.khawater.sounds.pick')}</Button>
        <span className="min-w-0 flex-1 truncate text-xs text-sub" dir="auto">
          {file ? `${file.file.name} · ${clock(file.ms / 1000)}` : t('admin.khawater.sounds.file')}
        </span>
        <input
          ref={picker}
          type="file"
          accept=".mp3,.m4a,audio/mpeg,audio/mp4"
          className="hidden"
          aria-label={t('admin.khawater.sounds.pick')}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void pick(f);
          }}
        />
      </div>
      {field('title', t('admin.khawater.sounds.name'), 80)}
      {field('artist', t('admin.khawater.sounds.artist'), 80)}
      <SelectField
        label={t('admin.khawater.sounds.kind')}
        placeholder={t('admin.khawater.sounds.kind')}
        value={category}
        onChange={(e) => {
          setCategory(e.target.value as SoundCategory);
        }}
        options={SOUND_CATEGORIES.map((c) => ({
          value: c,
          label: t(`khawater.editor.kinds.${c}`),
        }))}
      />
      {field(
        'credit',
        t('admin.khawater.sounds.credit'),
        300,
        t('admin.khawater.sounds.creditHint'),
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
        <input
          type="checkbox"
          checked={rights}
          onChange={(e) => {
            setRights(e.target.checked);
          }}
          className="size-5 accent-brand"
        />
        {t('admin.khawater.sounds.rights')}
      </label>
      <Button
        type="submit"
        variant="primary"
        size="lg"
        disabled={!file || !rights || !v.title.trim() || add.isPending}
      >
        {t(add.isPending ? 'admin.khawater.sounds.adding' : 'admin.khawater.sounds.add')}
      </Button>
    </form>
  );
}
