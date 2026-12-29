import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  hideLiveComment,
  kickFromLive,
  pinLiveNote,
  sendLiveComment,
  type LiveComment,
} from '@/api/live';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';

const ACTION = 'h-12 rounded-chip bg-chip px-4 text-start font-bold hover:bg-chip-hover';

/** Comments over the video and the box to write one. The host and the admin tap one to act on it. */
export function LiveChat({
  id,
  comments,
  manage,
  refresh,
  drop,
}: {
  id: string;
  comments: LiveComment[];
  manage: boolean;
  refresh: () => Promise<unknown>;
  drop: (test: (c: LiveComment) => boolean) => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<LiveComment | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const newest = comments.at(-1)?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [newest]);

  const run = async (fn: () => Promise<void>, after: () => void) => {
    setBusy(true);
    try {
      await fn();
      after();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <ul
        ref={list}
        aria-label={t('live.comments')}
        aria-live="polite"
        // Focusable: a keyboard can scroll it.
        tabIndex={0}
        className="flex max-h-[34dvh] touch-pan-y flex-col items-start gap-1.5 overflow-y-auto"
      >
        {comments.map((c) => {
          const line = (
            <>
              <b className={c.host ? 'text-[#ffd54a]' : 'text-[#9fe8d8]'}>{c.name}</b>{' '}
              <span dir="auto">{c.body}</span>
            </>
          );
          const look =
            'max-w-full rounded-2xl bg-black/60 px-3 py-1.5 text-start text-sm break-words text-white';
          return (
            <li key={c.id} className="max-w-[88%]">
              {manage || c.mine ? (
                <button
                  type="button"
                  className={look}
                  onClick={() => {
                    setPicked(c);
                  }}
                >
                  {line}
                </button>
              ) : (
                <p className={look}>{line}</p>
              )}
            </li>
          );
        })}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!body.trim() || busy) return;
          void run(
            () => sendLiveComment(phone, id, body),
            () => {
              setBody('');
              void refresh();
            },
          );
        }}
      >
        <input
          value={body}
          maxLength={200}
          enterKeyHint="send"
          aria-label={t('live.write')}
          placeholder={t('live.write')}
          onChange={(e) => {
            setBody(e.target.value);
          }}
          className="h-11 min-w-0 flex-1 rounded-pill border border-white/40 bg-black/60 px-4 text-base text-white outline-none placeholder:text-white/80 focus:border-white"
        />
        <button
          type="submit"
          disabled={busy || !body.trim()}
          className="h-11 shrink-0 rounded-pill bg-white px-4 text-sm font-extrabold text-black disabled:opacity-60"
        >
          {t('live.send')}
        </button>
      </form>
      <Sheet
        open={picked !== null}
        onOpenChange={(o) => {
          if (!o) setPicked(null);
        }}
        title={picked?.name ?? ''}
        description={picked?.body}
      >
        <div className="flex flex-col gap-2 pb-4">
          {manage ? (
            <button
              type="button"
              disabled={busy}
              className={ACTION}
              onClick={() => {
                if (!picked) return;
                const text = picked.host ? picked.body : `${picked.name}: ${picked.body}`;
                void run(
                  () => pinLiveNote(phone, id, text),
                  () => {
                    setPicked(null);
                    void refresh();
                  },
                );
              }}
            >
              📌 {t('live.pinComment')}
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            className={ACTION}
            onClick={() => {
              if (!picked) return;
              const c = picked;
              void run(
                () => hideLiveComment(phone, c.id),
                () => {
                  drop((x) => x.id === c.id);
                  setPicked(null);
                },
              );
            }}
          >
            {t('live.hideComment')}
          </button>
          {manage && picked && !picked.mine && !picked.host ? (
            <button
              type="button"
              disabled={busy}
              className={`${ACTION} text-danger`}
              onClick={() => {
                const c = picked;
                void run(
                  () => kickFromLive(phone, id, c.member),
                  () => {
                    drop((x) => x.member === c.member);
                    setPicked(null);
                    toast(t('live.kicked'));
                  },
                );
              }}
            >
              {t('live.kick')}
            </button>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}

/** «مباشر» in red with how many are watching. */
export function LiveBadge({ viewers }: { viewers: number }) {
  const { t } = useTranslation();
  return (
    <span className="flex items-center gap-1.5">
      <span className="rounded-md bg-[#d6002b] px-2 py-1 text-xs font-extrabold text-white">
        {t('live.badge')}
      </span>
      <span className="rounded-md bg-black/60 px-2 py-1 text-xs font-bold text-white tabular-nums">
        {t('live.viewers', { n: viewers })}
      </span>
    </span>
  );
}
