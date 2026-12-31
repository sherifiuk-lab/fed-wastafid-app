import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { releaseReelVideo, takeReelVideo } from '../reelVideos';
import { STORY_VIDEO_MAX_MS } from './media';

/**
 * A story's video, with its sound from the first moment: it plays on one of the elements the tap
 * that opened the stories allowed (reelVideos.ts), so an iPhone does not silence the next ones.
 */
export function StoryVideo({
  id,
  url,
  poster,
  label,
  fit,
  muted,
  paused,
  onShape,
  onProgress,
  onEnd,
  onSilenced,
}: {
  id: string;
  url: string;
  poster: string;
  label: string;
  fit: string;
  muted: boolean;
  paused: boolean;
  /** Width ÷ height, once known. */
  onShape: (ratio: number) => void;
  /** 0 to 1. */
  onProgress: (part: number) => void;
  onEnd: () => void;
  /** The phone refused the sound: this one plays silent. */
  onSilenced: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const shape = useEffectEvent(onShape);
  const progress = useEffectEvent(onProgress);
  const end = useEffectEvent(onEnd);
  const silenced = useEffectEvent(onSilenced);

  useLayoutEffect(() => {
    const box = host.current;
    if (!box) return;
    const key = `story:${id}`;
    const v = takeReelVideo(key);
    const onSize = () => {
      if (v.videoHeight > 0) shape(v.videoWidth / v.videoHeight);
    };
    const onTime = () => {
      const total = Math.min(
        Number.isFinite(v.duration) && v.duration > 0 ? v.duration * 1000 : STORY_VIDEO_MAX_MS,
        STORY_VIDEO_MAX_MS,
      );
      const f = (v.currentTime * 1000) / total;
      if (f >= 1) end();
      else progress(f);
    };
    const onEnded = () => {
      end();
    };
    v.addEventListener('loadedmetadata', onSize);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnded);
    v.loop = false;
    if (poster) v.poster = poster;
    v.preload = 'auto';
    v.src = url;
    box.append(v);
    video.current = v;
    return () => {
      v.removeEventListener('loadedmetadata', onSize);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnded);
      v.loop = true;
      video.current = null;
      releaseReelVideo(key);
    };
  }, [id, url, poster]);

  useLayoutEffect(() => {
    const v = video.current;
    if (!v) return;
    v.className = `size-full ${fit}`;
    v.setAttribute('aria-label', label);
  }, [id, url, fit, label]);

  useEffect(() => {
    if (video.current) video.current.muted = muted;
  }, [id, url, muted]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (paused) {
      v.pause();
      return;
    }
    let live = true;
    v.play().catch((e: unknown) => {
      if (!live || v.muted || !(e instanceof DOMException) || e.name !== 'NotAllowedError') return;
      v.muted = true;
      silenced();
      void v.play().catch(() => undefined);
    });
    return () => {
      live = false;
    };
  }, [id, url, paused]);

  return <div ref={host} className="absolute inset-0" />;
}
