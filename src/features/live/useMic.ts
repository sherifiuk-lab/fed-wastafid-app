import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { askToSpeak, speakTicket, type LiveState } from '@/api/live';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { onLost, openMic, publish } from './rtc';

const stopAll = (m: MediaStream | null) => {
  m?.getTracks().forEach((x) => {
    x.stop();
  });
};

interface Link {
  /** The open microphone; null once it is closed. */
  media: { current: MediaStream | null };
  pc: { current: RTCPeerConnection | null };
}

/** Sends the sound up. After a cut: again, on a new connection, until one works. */
async function connect(link: Link, phone: string, id: string): Promise<void> {
  const m = link.media.current;
  if (!m) return;
  const next = await publish(m, await speakTicket(phone, id), 'speak');
  // Closed meanwhile.
  if (link.media.current !== m) {
    next.close();
    return;
  }
  link.pc.current?.close();
  link.pc.current = next;
  onLost(next, () => {
    void (async () => {
      for (let n = 0; n < 10 && link.media.current === m; n++) {
        try {
          await connect(link, phone, id);
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    })();
  });
}

/** A viewer's microphone: on only by their own tap, after the host said yes. */
export function useMic(id: string, state: LiveState | null, refresh: () => Promise<unknown>) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [step, setStep] = useState<'off' | 'starting' | 'on'>('off');
  const [muted, setMuted] = useState(false);
  // Just closed: an answer already on its way still says I may talk.
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!quiet) return;
    const timer = setTimeout(() => {
      setQuiet(false);
    }, 6000);
    return () => {
      clearTimeout(timer);
    };
  }, [quiet]);
  const media = useRef<MediaStream | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  // The database's answer that I am heard came at least once.
  const known = useRef(false);

  const shut = useCallback(() => {
    stopAll(media.current);
    media.current = null;
    pc.current?.close();
    pc.current = null;
    known.current = false;
    setStep('off');
    setMuted(false);
  }, []);

  const left = useRef(false);
  const start = async () => {
    setStep('starting');
    let m: MediaStream;
    try {
      m = await openMic();
    } catch {
      setStep('off');
      toastError(t('live.micRefused'));
      return;
    }
    if (left.current) {
      stopAll(m);
      return;
    }
    media.current = m;
    try {
      await connect({ media, pc }, phone, id);
      if (media.current !== m) return;
      setStep('on');
      await refresh();
    } catch (e) {
      shut();
      toastError(errorText(e));
    }
  };

  const stop = () => {
    shut();
    setQuiet(true);
    askToSpeak(phone, id, false).then(
      () => void refresh(),
      () => undefined,
    );
  };

  const toggle = () => {
    media.current?.getAudioTracks().forEach((x) => {
      x.enabled = muted;
    });
    setMuted(!muted);
  };

  // The host took the microphone away, or the broadcast is over.
  const speak = state?.speak;
  const over = state?.status === 'ended' || state?.status === 'kicked';
  useEffect(() => {
    if (speak === 'on') known.current = true;
    if (!media.current || !(over || (known.current && !speak))) return;
    const timer = setTimeout(() => {
      shut();
      if (!over) toast(t('live.speakOver'));
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [speak, over, state, shut, t]);

  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      if (!media.current) return;
      stopAll(media.current);
      media.current = null;
      pc.current?.close();
      void askToSpeak(phone, id, false).catch(() => undefined);
    };
  }, [id, phone]);

  return { step, quiet, muted, start, stop, toggle };
}
