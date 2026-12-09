import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  deleteQuestion,
  getAdminQuestions,
  saveQuestion,
  skipQuestion,
  type AdminQuestion,
  type AdminQuestions,
} from '@/api/posts';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';

const KEY = ['admin', 'questions'] as const;
const MAX = 150;
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const dayText = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('ar-EG-u-nu-latn', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

type When = 'turn' | 'day' | 'today';
type Draft = { id: string | null; body: string; active: boolean; when: When; day: string };

/** «سؤال النهارده»: today's question, change it or move on, and every question with its turn. */
export function QuestionsAdmin() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: getAdminQuestions });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<AdminQuestions>, done?: string) => {
    setBusy(true);
    try {
      queryClient.setQueryData(KEY, await fn());
      void queryClient.invalidateQueries({ queryKey: ['posts', 'question'] });
      if (done) toast(done);
      return true;
    } catch (e) {
      toastError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const open = (x: AdminQuestion | null, when: When = 'turn') => {
    const today = cairoToday();
    setDraft(
      x
        ? {
            id: x.id,
            body: x.body,
            active: x.active,
            when: x.show_on ? (x.show_on === today ? 'today' : 'day') : 'turn',
            day: x.show_on ?? today,
          }
        : { id: null, body: '', active: true, when, day: today },
    );
  };
  const save = async () => {
    if (!draft) return;
    const show_on =
      draft.when === 'turn' ? null : draft.when === 'today' ? cairoToday() : draft.day;
    if (
      await run(
        () => saveQuestion({ id: draft.id, body: draft.body, active: draft.active, show_on }),
        t('admin.questions.saved'),
      )
    )
      setDraft(null);
  };

  const d = q.data;
  if (!d) return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  const when = (x: AdminQuestion) => {
    if (!x.active) return t('admin.questions.off');
    if (x.in_days === 0) return t('admin.questions.today');
    if (x.in_days === 1) return t('admin.questions.tomorrow');
    if (x.in_days !== null) return t('admin.questions.inDays', { n: formatCount(x.in_days) });
    if (x.show_on) return t('admin.questions.on', { day: dayText(x.show_on) });
    return t('admin.questions.later');
  };

  return (
    <div>
      {d.today ? (
        <section className="m-4 rounded-sheet bg-gradient-to-l from-[#fff3cc] to-[#ffe08a] p-4 text-[#3a2a00]">
          <p className="text-xs font-extrabold text-[#6b4a00]">
            {t('admin.questions.showingToday', { day: dayText(cairoToday()) })}
          </p>
          <p className="mt-1 text-base font-extrabold">{d.today.body}</p>
          <p className="mt-1 text-xs text-[#6b4a00]">
            {t('admin.questions.answers', { n: formatCount(d.today.answers) })}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                open(null, 'today');
              }}
            >
              ✏️ {t('admin.questions.change')}
            </Button>
            <Button
              disabled={busy}
              onClick={() => void run(skipQuestion, t('admin.questions.skipped'))}
            >
              ⏭️ {t('admin.questions.skip')}
            </Button>
          </div>
        </section>
      ) : null}

      <div className="flex items-center justify-between ps-4 pe-4 pb-2">
        <h3 className="font-bold">
          {t('admin.questions.all', { n: formatCount(d.items.length) })}
        </h3>
        <Button
          variant="primary"
          onClick={() => {
            open(null);
          }}
        >
          + {t('admin.questions.new')}
        </Button>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {d.items.map((x) => (
          <li key={x.id} className="flex items-center gap-3 ps-4 pe-4 py-3">
            <button
              type="button"
              onClick={() => {
                open(x);
              }}
              className="min-w-0 flex-1 text-start"
            >
              <span className={cn('block text-sm font-semibold', !x.active && 'text-sub')}>
                {x.body}
              </span>
              <span
                className={cn(
                  'block text-xs',
                  x.show_on && x.active ? 'font-bold text-[#5f3dc4]' : 'text-sub',
                )}
              >
                {x.show_on && x.active ? '📅 ' : ''}
                {when(x)}
                {x.answers > 0
                  ? ` · ${t('admin.questions.answersAll', { n: formatCount(x.answers) })}`
                  : ''}
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={x.active}
              aria-label={x.body}
              disabled={busy}
              onClick={() =>
                void run(() =>
                  saveQuestion({ id: x.id, body: x.body, active: !x.active, show_on: x.show_on }),
                )
              }
              className={cn(
                "relative h-7 w-12 shrink-0 rounded-full transition-colors after:absolute after:-inset-2 after:content-['']",
                x.active ? 'bg-brand' : 'bg-[#c9d1d5]',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'absolute top-1 size-5 rounded-full bg-white shadow transition-all',
                  x.active ? 'start-1' : 'end-1',
                )}
              />
            </button>
          </li>
        ))}
      </ul>

      <Sheet
        open={draft !== null}
        onOpenChange={(o) => {
          if (!o) setDraft(null);
        }}
        title={draft?.id ? t('admin.questions.edit') : t('admin.questions.new')}
      >
        {draft ? (
          <div className="flex flex-col gap-3 pb-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-sub">{t('admin.questions.body')}</span>
              <textarea
                dir="auto"
                rows={3}
                maxLength={MAX}
                value={draft.body}
                onChange={(e) => {
                  setDraft({ ...draft, body: e.target.value });
                }}
                className="w-full rounded-chip border border-line bg-surface p-3 text-[16px] outline-none focus:border-ink"
              />
              <span className="text-xs text-sub" dir="ltr">
                {draft.body.length} / {MAX}
              </span>
            </label>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold text-sub">
                {t('admin.questions.when')}
              </legend>
              {(['turn', 'day', 'today'] as const).map((w) => (
                <label
                  key={w}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-chip border p-3',
                    draft.when === w ? 'border-brand bg-read-soft' : 'border-line',
                  )}
                >
                  <input
                    type="radio"
                    name="q-when"
                    checked={draft.when === w}
                    onChange={() => {
                      setDraft({ ...draft, when: w });
                    }}
                    className="size-5 accent-brand"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">
                      {t(`admin.questions.whenOpts.${w}`)}
                    </span>
                    <span className="block text-xs text-sub">
                      {t(`admin.questions.whenHints.${w}`)}
                    </span>
                  </span>
                </label>
              ))}
              {draft.when === 'day' ? (
                <input
                  type="date"
                  aria-label={t('admin.questions.day')}
                  value={draft.day}
                  min={cairoToday()}
                  onChange={(e) => {
                    setDraft({ ...draft, day: e.target.value });
                  }}
                  className="h-11 rounded-chip border border-line bg-surface px-3 text-[16px]"
                />
              ) : null}
            </fieldset>
            <div className="mt-1 flex gap-2">
              <Button
                variant="primary"
                className="flex-1"
                disabled={busy || draft.body.trim().length < 3}
                onClick={() => void save()}
              >
                {t('admin.questions.save')}
              </Button>
              {draft.id ? (
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    const id = draft.id;
                    if (!id) return;
                    void run(() => deleteQuestion(id), t('admin.questions.deleted')).then((ok) => {
                      if (ok) setDraft(null);
                    });
                  }}
                >
                  {t('admin.questions.delete')}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
