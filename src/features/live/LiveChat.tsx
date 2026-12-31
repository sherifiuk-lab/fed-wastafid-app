import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  hideLiveComment,
  kickFromLive,
  pinLiveNote,
  sendLiveComment,
  type LiveComment,
} from '@/api/live';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/components/ui/cn';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { LiveIcon } from './LiveIcons';

const ACTION = 'h-12 rounded-chip bg-chip px-4 text-start font-bold hover:bg-chip-hover';

/** Comments over the video and the box to write one. The host and the admin tap one to act on it. */
export function LiveChat({
  id,
  comments,
  manage,
  refresh,
  drop,
  faces,
  rail,
  idle,
  after,
  room = 'full',
}: {
  id: string;
  comments: LiveComment[];
  manage: boolean;
  refresh: () => Promise<unknown>;
  drop: (test: (c: LiveComment) => boolean) => void;
  /** The photos known here (the host, the top fans, those who talk, me), by member. */
  faces: ReadonlyMap<string, string>;
  /** The buttons beside the comments. */
  rail: ReactNode;
  /** In the box while nothing is written. */
  idle?: ReactNode;
  /** After the box. */
  after?: ReactNode;
  /** A question takes some of the room (`some`); the wheel leaves the last comment only (`line`). */
  room?: 'full' | 'some' | 'line';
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
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <ul
          ref={list}
          aria-label={t('live.comments')}
          aria-live="polite"
          // Focusable: a keyboard can scroll it.
          tabIndex={0}
          className={cn(
            'flex min-w-0 flex-1 touch-pan-y flex-col items-start gap-2.5 overflow-y-auto [scrollbar-width:none]',
            {
              full: 'max-h-[30dvh] short:max-h-28',
              some: 'max-h-[22dvh] short:max-h-16',
              line: 'max-h-12',
            }[room],
          )}
        >
          {comments.map((c) => {
            const line = (
              <>
                <Avatar
                  name={c.name}
                  seed={c.member}
                  src={faces.get(c.member) ?? c.avatar}
                  size={30}
                />
                <span className="min-w-0 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">
                  <b
                    className={cn(
                      'block text-xs font-semibold',
                      c.host ? 'text-[#ffe08a]' : 'text-mint',
                    )}
                  >
                    {c.name}
                  </b>
                  <span dir="auto" className="break-words">
                    {c.body}
                  </span>
                </span>
              </>
            );
            const look = 'flex max-w-full items-start gap-2 text-start text-sm text-white';
            return (
              <li key={c.id} className="max-w-full">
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
        <div
          className={cn(
            'flex shrink-0 gap-2.5',
            room !== 'line' && 'flex-col',
            room === 'some' && 'short:flex-row',
          )}
        >
          {rail}
        </div>
      </div>
      <form
        className="flex items-center gap-2.5"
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
        <div className="flex h-13 min-w-0 flex-1 items-center rounded-pill bg-[#2a4d47] pe-1 focus-within:ring-2 focus-within:ring-white">
          <input
            value={body}
            maxLength={200}
            enterKeyHint="send"
            aria-label={t('live.write')}
            placeholder={t('live.write')}
            onChange={(e) => {
              setBody(e.target.value);
            }}
            className="h-full min-w-0 flex-1 bg-transparent px-5 text-base text-white outline-none placeholder:text-white/90"
          />
          {body.trim() ? (
            <button
              type="submit"
              disabled={busy}
              aria-label={t('live.send')}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-[#006b58] disabled:opacity-60"
            >
              <LiveIcon name="send" />
            </button>
          ) : (
            idle
          )}
        </div>
        {after}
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
