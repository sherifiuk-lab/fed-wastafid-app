import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  deleteLevel,
  getAdminLevels,
  resetLevelDevice,
  saveLevel,
  saveLevelSettings,
  type AdminLevels,
  type Level,
} from '@/api/levels';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { TwoDevicesAlert } from './TwoDevicesAlert';
import { TWO_DEVICES_KEY } from './useTwoDevices';

const KEY = ['admin', 'levels'] as const;

/** «المستويات»: switch on/off, the daily caps, the ladder, and who spends the most time. */
export function LevelsSection() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: getAdminLevels });
  const [settings, setSettings] = useState<AdminLevels['settings'] | null>(null);
  const [draft, setDraft] = useState<Level | null>(null);
  const [freeing, setFreeing] = useState<{ phone: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const d = q.data;

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await fn();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: KEY }),
        queryClient.invalidateQueries({ queryKey: TWO_DEVICES_KEY }),
      ]);
      toast(done);
      return true;
    } catch (e) {
      toastError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (q.isPending)
    return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (!d) return <p className="py-8 text-center text-sm text-sub">{errorText(q.error)}</p>;
  const s = settings ?? d.settings;
  const nextLevel = Math.max(0, ...d.levels.map((l) => l.level)) + 1;

  return (
    <div className="flex flex-col gap-4 ps-4 pe-4 py-4">
      <TwoDevicesAlert
        onFree={(m) => {
          setFreeing({ phone: m.phone, name: m.name });
        }}
      />
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          { k: 'active', v: d.active_today },
          { k: 'hours', v: d.hours_today },
          { k: 'adHours', v: d.ad_hours_today },
        ].map((x) => (
          <div key={x.k} className="flex flex-col-reverse rounded-chip bg-chip py-3">
            <dt className="text-xs text-sub">{t(`admin.levels.today.${x.k as 'active'}`)}</dt>
            <dd className="text-xl font-extrabold tabular-nums">{formatCount(x.v)}</dd>
          </div>
        ))}
      </dl>

      <section className="rounded-sheet border border-line p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-extrabold">{t('admin.levels.switch')}</h3>
          <button
            type="button"
            role="switch"
            aria-checked={s.enabled}
            aria-label={t('admin.levels.switch')}
            onClick={() => {
              setSettings({ ...s, enabled: !s.enabled });
            }}
            className={cn(
              "relative h-7 w-12 shrink-0 rounded-full transition-colors after:absolute after:-inset-2 after:content-['']",
              s.enabled ? 'bg-brand' : 'bg-[#c9d1d5]',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'absolute top-1 size-5 rounded-full bg-white shadow transition-all',
                s.enabled ? 'start-1' : 'end-1',
              )}
            />
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <TextField
            label={t('admin.levels.appCap')}
            type="number"
            inputMode="numeric"
            min={30}
            max={1440}
            value={String(s.app_cap_minutes)}
            onChange={(e) => {
              setSettings({ ...s, app_cap_minutes: Number(e.target.value) });
            }}
          />
          <TextField
            label={t('admin.levels.adCap')}
            type="number"
            inputMode="numeric"
            min={10}
            max={s.app_cap_minutes}
            value={String(s.ad_cap_minutes)}
            onChange={(e) => {
              setSettings({ ...s, ad_cap_minutes: Number(e.target.value) });
            }}
          />
        </div>
        <p className="mt-2 text-xs text-sub">{t('admin.levels.capHint')}</p>
        <Button
          variant="primary"
          className="mt-3 w-full"
          disabled={busy || !settings}
          onClick={() => {
            void run(() => saveLevelSettings(s), t('admin.levels.saved')).then((ok) => {
              if (ok) setSettings(null);
            });
          }}
        >
          {t('admin.levels.saveSettings')}
        </Button>
      </section>

      <section>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold">{t('admin.levels.ladder')}</h3>
          <Button
            disabled={nextLevel > 50}
            onClick={() => {
              setDraft({ level: nextLevel, name: '', emoji: '⭐', min_hours: 0, min_followers: 0 });
            }}
          >
            {t('admin.levels.add')}
          </Button>
        </div>
        <ul className="mt-2 divide-y divide-line">
          {d.levels.map((l) => (
            <li key={l.level}>
              <button
                type="button"
                onClick={() => {
                  setDraft(l);
                }}
                className="flex w-full items-center gap-3 py-2.5 text-start"
              >
                <span
                  aria-hidden
                  className="grid size-10 place-items-center rounded-full bg-chip text-xl"
                >
                  {l.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">
                    {t('levels.levelN', { n: formatCount(l.level), name: l.name })}
                  </span>
                  <span className="block text-xs text-sub">
                    {t('levels.needs', {
                      h: formatCount(l.min_hours),
                      f: formatCount(l.min_followers),
                    })}
                  </span>
                </span>
                <span aria-hidden className="text-sub">
                  ‹
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="text-base font-extrabold">{t('admin.levels.top')}</h3>
        <p className="text-xs text-sub">{t('admin.levels.topHint')}</p>
        {d.top.length === 0 ? (
          <p className="py-6 text-center text-sm text-sub">{t('admin.levels.none')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {d.top.map((m) => (
              <li key={m.phone} className="flex items-center gap-3 py-2.5">
                <span aria-hidden className="text-2xl">
                  {m.level?.emoji ?? '🌱'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">
                    {m.name}{' '}
                    <bdi dir="ltr" className="text-xs font-normal text-sub">
                      {m.phone}
                    </bdi>
                  </span>
                  <span className="block text-xs whitespace-pre-line text-sub">
                    {t('admin.levels.row', {
                      h: formatCount(m.hours),
                      app: formatCount(m.app_hours),
                      ad: formatCount(m.ad_hours),
                      days: formatCount(m.days),
                    })}
                  </span>
                  {m.capped_days >= 5 ? (
                    <span className="mt-0.5 inline-block rounded-pill bg-gold-soft px-2 text-[11px] font-bold text-gold-ink">
                      ⚠️ {t('admin.levels.capped', { n: formatCount(m.capped_days) })}
                    </span>
                  ) : null}
                </span>
                <Button
                  onClick={() => {
                    setFreeing({ phone: m.phone, name: m.name });
                  }}
                >
                  {t('admin.levels.freeDevice')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Sheet
        open={draft !== null}
        onOpenChange={(o) => {
          if (!o) setDraft(null);
        }}
        title={draft ? t('admin.levels.edit', { n: formatCount(draft.level) }) : ''}
      >
        {draft ? (
          <div className="flex flex-col gap-3 pb-2">
            <div className="grid grid-cols-[1fr_5rem] gap-3">
              <TextField
                label={t('admin.levels.name')}
                value={draft.name}
                maxLength={30}
                onChange={(e) => {
                  setDraft({ ...draft, name: e.target.value });
                }}
              />
              <TextField
                label={t('admin.levels.emoji')}
                value={draft.emoji}
                maxLength={8}
                onChange={(e) => {
                  setDraft({ ...draft, emoji: e.target.value });
                }}
              />
            </div>
            {draft.level > 1 ? (
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label={t('admin.levels.hours')}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={String(draft.min_hours)}
                  onChange={(e) => {
                    setDraft({ ...draft, min_hours: Number(e.target.value) });
                  }}
                />
                <TextField
                  label={t('admin.levels.followers')}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={String(draft.min_followers)}
                  onChange={(e) => {
                    setDraft({ ...draft, min_followers: Number(e.target.value) });
                  }}
                />
              </div>
            ) : (
              <p className="text-xs text-sub">{t('admin.levels.firstHint')}</p>
            )}
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                void run(() => saveLevel(draft), t('admin.levels.saved')).then((ok) => {
                  if (ok) setDraft(null);
                });
              }}
            >
              {t('admin.levels.save')}
            </Button>
            {draft.level > 1 && d.levels.some((l) => l.level === draft.level) ? (
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => {
                  void run(() => deleteLevel(draft.level), t('admin.levels.deleted')).then((ok) => {
                    if (ok) setDraft(null);
                  });
                }}
              >
                {t('admin.levels.delete')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Sheet>
      <ConfirmSheet
        open={freeing !== null}
        title={t('admin.levels.freeTitle', { name: freeing?.name ?? '' })}
        body={t('admin.levels.freeBody')}
        confirmLabel={t('admin.levels.freeDevice')}
        busy={busy}
        onConfirm={() => {
          if (!freeing) return;
          void run(() => resetLevelDevice(freeing.phone), t('admin.levels.freed')).then(() => {
            setFreeing(null);
          });
        }}
        onClose={() => {
          setFreeing(null);
        }}
      />
    </div>
  );
}
