import { useEffect } from 'react';
import { getMyPhotoData, setMyAvatarFiles } from '@/api/account';
import { useSession } from '@/state/session';
import { uploadAvatar } from './useAvatarUpload';

const KEY = 'fw-photo-move-at';
const DAY = 24 * 3600 * 1000;

function readLastTry(): number {
  try {
    return Number(localStorage.getItem(KEY) ?? 0) || 0;
  } catch {
    return Date.now();
  }
}

/** Whether to try now: a base64 photo, and no try on this phone in the last day. */
export function shouldMovePhoto(avatar: string, lastTry: number, now = Date.now()): boolean {
  return avatar.startsWith('data:image/') && now - lastTry > DAY;
}

/**
 * Photos from before they were files are base64 text that every list carries. The first time
 * such a member opens the app, their photo is turned into WebP files and saved, quietly; if
 * anything fails it is tried again the next day.
 */
export function usePhotoMove(): void {
  const phone = useSession((s) => s.account?.phone ?? '');
  const avatar = useSession((s) => s.account?.avatar ?? '');
  const update = useSession((s) => s.update);
  useEffect(() => {
    if (!phone) return;
    if (!shouldMovePhoto(avatar, readLastTry())) return;
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    void (async () => {
      const old = await getMyPhotoData(phone);
      if (!old) return;
      const source = await (await fetch(old.big || old.small)).blob();
      const [url, hd] = await uploadAvatar(phone, source);
      await setMyAvatarFiles(phone, url, hd);
      update({ avatar: url });
    })().catch(() => undefined);
  }, [phone, avatar, update]);
}
