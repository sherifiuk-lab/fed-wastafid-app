import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlayIcon, SoundOffIcon, SoundOnIcon } from '@/components/icons';
import { AD_VIDEO_ATTR, useAdSound } from './adSound';
import { useListPlayer } from './listPlayer';

/**
 * An ad video inside a list: the same player behaviour as the home strip (muted autoplay while
 * on screen, tap to pause, one speaker button), 16:9. It is downloaded only once it is on
 * screen, from the same address as on the home page, so the phone keeps one copy.
 */
export function AdVideo({
  id,
  url,
  poster = '',
  title,
  onScreen,
}: {
  id: string;
  url: string;
  /** Still picture until the first frame ('' = none). */
  poster?: string;
  title: string;
  onScreen: boolean;
}) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const muted = useAdSound((s) => s.muted);
  const setMuted = useAdSound((s) => s.setMuted);
  const playingId = useListPlayer((s) => s.id);
  const claim = useListPlayer((s) => s.claim);
  const release = useListPlayer((s) => s.release);
  const [userPaused, setUserPaused] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [wasOn, setWasOn] = useState(onScreen);
  if (wasOn !== onScreen) {
    setWasOn(onScreen);
    if (!onScreen) setUserPaused(false);
  }
  const mine = playingId === id;

  useEffect(() => {
    if (onScreen && !unsupported) claim(id);
    else release(id);
  }, [onScreen, unsupported, playingId, id, claim, release]);
  useEffect(() => () => release(id), [id, release]);

  const play = useCallback(() => {
    const v = video.current;
    if (!v) return;
    v.muted = useAdSound.getState().muted;
    v.play().then(
      () => {
        setNeedsTap(false);
      },
      (e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        if (!v.muted) {
          v.muted = true;
          v.play().catch(() => {
            setNeedsTap(true);
          });
          return;
        }
        setNeedsTap(true);
      },
    );
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (mine && onScreen && !userPaused) play();
    else v.pause();
  }, [mine, onScreen, userPaused, play]);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (needsTap || v.paused) {
      setUserPaused(false);
      play();
    } else {
      setUserPaused(true);
      v.pause();
    }
  };

  return (
    <div className="relative aspect-video overflow-hidden bg-black">
      <video
        ref={video}
        src={url}
        poster={poster || undefined}
        {...{ [AD_VIDEO_ATTR]: '' }}
        muted
        playsInline
        loop
        preload={mine && onScreen ? 'auto' : 'none'}
        aria-label={title}
        className="size-full object-contain"
        onPlaying={() => {
          setNeedsTap(false);
        }}
        onError={() => {
          setUnsupported(true);
        }}
      />
      {unsupported ? (
        <p className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-pill bg-black/70 px-3 py-1.5 text-sm text-white">
          {t('home.ads.videoUnsupported')}
        </p>
      ) : (
        <>
          <button
            type="button"
            aria-label={needsTap || userPaused ? t('home.ads.playVideo') : t('home.ads.pauseVideo')}
            onClick={toggle}
            className="absolute inset-0 grid place-items-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
          >
            {needsTap || userPaused || !mine ? (
              <span className="grid size-14 place-items-center rounded-full bg-black/60 text-white">
                <PlayIcon size={28} />
              </span>
            ) : null}
          </button>
          <button
            type="button"
            aria-label={muted ? t('home.ads.soundOn') : t('home.ads.soundOff')}
            aria-pressed={!muted}
            onClick={() => {
              setMuted(!muted);
            }}
            className="absolute bottom-3 start-2.5 grid size-9 place-items-center rounded-full bg-black/60 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white after:absolute after:-inset-1 after:content-['']"
          >
            {muted ? <SoundOffIcon /> : <SoundOnIcon />}
          </button>
        </>
      )}
    </div>
  );
}
