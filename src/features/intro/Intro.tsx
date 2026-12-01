import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { playIntroJingle } from './jingle';
import './intro.css';

const SHOW_MS = 2900;
const SHOW_REDUCED_MS = 700;
const EXIT_MS = 420;
/** Lets e2e tests see the intro (automated browsers skip it). */
export const INTRO_TEST_KEY = 'fw_intro_test';

function shouldShow(): boolean {
  try {
    if (navigator.webdriver && !sessionStorage.getItem(INTRO_TEST_KEY)) return false;
  } catch {
    // storage blocked: fall through
  }
  return true;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SPARKS = [
  'M888 392 L912 306 A27 27 0 0 1 962 326 L918 404 A16 16 0 0 1 888 392 Z',
  'M948 452 L1022 398 A26 26 0 0 1 1050 442 L962 476 A14 14 0 0 1 948 452 Z',
  'M972 494 L1056 500 A27 27 0 0 1 1050 548 L968 520 A14 14 0 0 1 972 494 Z',
];

function Sparks() {
  return SPARKS.map((d) => <path key={d} className="fw-i-spark" d={d} />);
}

/**
 * Animated launch screen: the gift pops, the lid hops, the bow opens, the sparks flash, then
 * the name rises and the screen hands over to the app. Tap anywhere to skip.
 * Same artwork and geometry as brand/icon-*.svg.
 */
export function Intro() {
  const { t } = useTranslation();
  const [stage, setStage] = useState<'on' | 'leaving' | 'off'>(() => (shouldShow() ? 'on' : 'off'));

  const leave = useCallback(() => {
    setStage((s) => (s === 'on' ? 'leaving' : s));
  }, []);

  // A short jingle in time with the animation. Browsers may keep it silent until the first
  // tap (autoplay rules); the installed app plays it.
  const showing = stage !== 'off';
  useEffect(() => {
    if (!showing || reducedMotion()) return;
    // Started once with the intro; fades out when it is gone (or skipped).
    return playIntroJingle();
  }, [showing]);

  useEffect(() => {
    if (stage === 'on') {
      const timer = window.setTimeout(leave, reducedMotion() ? SHOW_REDUCED_MS : SHOW_MS);
      return () => {
        window.clearTimeout(timer);
      };
    }
    if (stage === 'leaving') {
      const timer = window.setTimeout(() => {
        setStage('off');
      }, EXIT_MS);
      return () => {
        window.clearTimeout(timer);
      };
    }
    return undefined;
  }, [stage, leave]);

  if (stage === 'off') return null;

  return (
    <div
      role="presentation"
      aria-hidden
      data-testid="intro"
      onPointerDown={leave}
      className={`fw-intro fixed inset-0 z-[100] flex flex-col items-center justify-center gap-2 overflow-hidden text-white select-none ${stage === 'leaving' ? 'is-leaving' : ''}`}
    >
      <div className="relative grid place-items-center">
        <span className="fw-i-burst absolute size-[min(40vw,180px)] rounded-full border-[5px] border-white/80" />
        <svg viewBox="170 270 914 670" className="relative w-[min(58vw,250px)]" focusable="false">
          <g className="fw-i-box" fill="#fff">
            <path d="M382 665 H578 V920 H442 Q388 920 383 866 L368 680 Q367 665 382 665 Z" />
            <path d="M676 665 H872 Q887 665 886 680 L871 866 Q866 920 812 920 H676 Z" />
            <g className="fw-i-lid">
              <path d="M360 525 H578 V645 H360 A30 30 0 0 1 330 615 V555 A30 30 0 0 1 360 525 Z" />
              <path d="M676 525 H892 A30 30 0 0 1 922 555 V615 A30 30 0 0 1 892 645 H676 Z" />
              <g
                className="fw-i-bow"
                fill="none"
                stroke="#fff"
                strokeWidth="62"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <path d="M612 492 C566 402 486 342 436 366 C388 390 410 452 466 468 C520 484 572 490 612 492 Z" />
                <path d="M642 492 C688 402 768 342 818 366 C866 390 844 452 788 468 C734 484 682 490 642 492 Z" />
              </g>
            </g>
          </g>
          {/* Sparks on both sides keep the gift centred. */}
          <g fill="#fff">
            <Sparks />
          </g>
          <g fill="#fff" transform="translate(1254 0) scale(-1 1)">
            <Sparks />
          </g>
        </svg>
      </div>
      <p className="fw-i-name mt-4 text-[34px] leading-tight font-extrabold">{t('app.name')}</p>
      <p className="fw-i-tagline text-base font-semibold text-white/90">{t('intro.tagline')}</p>
    </div>
  );
}
