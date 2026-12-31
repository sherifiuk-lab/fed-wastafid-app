import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberFace } from '@/features/follows/MemberFace';
import { useCommunityStats, useHomeFaces } from '@/features/home/queries';
import { formatCompact, formatCount } from '@/lib/format';
import { useComposer } from './composerState';
import { useDailyQuestion } from './queries';

const EVERY_MS = 7000;
const FACE =
  'absolute inset-0 flex items-center gap-3 rounded-full text-start [backface-visibility:hidden]';

/**
 * Who is here now on one side, «سؤال النهارده» on the other. It turns slowly by itself, waits
 * while a finger or the keyboard is on it, and a tap on the numbers turns it at once.
 */
export function FlipCard() {
  const { t } = useTranslation();
  const community = useCommunityStats().data;
  const faces = (useHomeFaces().data ?? []).filter((f) => f.kind === 'online').slice(0, 4);
  const q = useDailyQuestion().data;
  const show = useComposer((s) => s.show);
  const [turns, setTurns] = useState(0);
  const [held, setHeld] = useState(false);
  const hasQuestion = Boolean(q);
  useEffect(() => {
    if (!hasQuestion || held) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setTimeout(() => {
      setTurns((n) => n + 1);
    }, EVERY_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [turns, held, hasQuestion]);
  const back = hasQuestion && turns % 2 === 1;
  return (
    <div
      className="mx-3 mb-4 h-[68px] [perspective:900px]"
      onPointerDown={() => {
        setHeld(true);
      }}
      onPointerUp={() => {
        setHeld(false);
      }}
      onPointerCancel={() => {
        setHeld(false);
      }}
      onPointerLeave={() => {
        setHeld(false);
      }}
      onFocus={(e) => {
        if (e.target.matches(':focus-visible')) setHeld(true);
      }}
      onBlur={() => {
        setHeld(false);
      }}
    >
      <div
        className="relative h-full transition-transform duration-[1500ms] ease-in-out [transform-style:preserve-3d]"
        style={{ transform: `rotateX(${String((hasQuestion ? turns : 0) * 180)}deg)` }}
      >
        <button
          type="button"
          inert={back}
          disabled={!hasQuestion}
          onClick={() => {
            setTurns((n) => n + 1);
          }}
          className={`${FACE} w-full bg-gradient-to-l from-flip-a to-flip-b ps-3 pe-4 text-white`}
        >
          {faces.length > 0 ? (
            <span aria-hidden className="flex shrink-0">
              {faces.map((f, i) => (
                <span
                  key={f.id}
                  className={`-ms-3.5 rounded-full border-2 border-flip-a first:ms-0 ${i === 3 ? 'max-[389px]:hidden' : ''}`}
                >
                  <MemberFace card={f} size={42} />
                </span>
              ))}
            </span>
          ) : null}
          {community ? (
            <span className="min-w-0 flex-1 ps-1">
              <span className="flex items-center gap-2 text-[16px] leading-7 font-extrabold tabular-nums">
                <span aria-hidden className="relative size-2.5 shrink-0 rounded-full bg-[#5ff0b5]">
                  <span className="absolute inset-0 animate-ping rounded-full bg-[#5ff0b5] motion-reduce:hidden" />
                </span>
                <span className="truncate">
                  {t('khawater.home.online', { n: formatCount(community.online ?? 0) })}
                </span>
              </span>
              <span className="block truncate text-[11.5px] leading-5 text-flip-sub tabular-nums">
                {t('khawater.home.community', {
                  members: formatCompact(community.members),
                  registered: formatCompact(community.registered),
                  visitors: formatCompact(community.visitors),
                })}
              </span>
            </span>
          ) : null}
        </button>
        {q ? (
          <section
            inert={!back}
            aria-label={t('khawater.question.label')}
            className={`${FACE} [transform:rotateX(180deg)] bg-gradient-to-l from-[#fff3cc] to-[#ffe08a] ps-5 pe-3.5 text-[#3a2a00]`}
          >
            <span aria-hidden className="shrink-0 text-2xl">
              💡
            </span>
            <div className="min-w-0 flex-1">
              <span className="block text-[11px] leading-4 text-[#6b4e00]">
                {t('khawater.question.label')}
              </span>
              <h3 className="line-clamp-2 text-[13px] leading-[18px] font-bold">{q.body}</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                show({ question: { id: q.id, body: q.body } });
              }}
              className="h-10 shrink-0 rounded-pill bg-[#3a2a00] px-4 text-sm font-bold text-white"
            >
              {q.answered ? t('khawater.question.answered') : `${t('khawater.question.answer')} ‹`}
            </button>
          </section>
        ) : null}
      </div>
    </div>
  );
}
