import { create } from 'zustand';
import { sharedIn, type SharedIn } from '@/lib/videoLink';

/** Something shared to the app from another one, waiting for «خاطرة جديدة» to open with it. */
export const useShareIn = create<{ waiting: SharedIn | null }>()(() => ({ waiting: null }));

const TAKEN = 'fw_share_taken';

/**
 * Reads `?share_text=…` (MainActivity.java, or the site's share_target). False when the address is
 * something else. The app gets the same address more than once (at the start, as an event, after a
 * reload): `share_id` says it was already taken.
 */
export function takeShare(search: string): boolean {
  const shared = sharedIn(search);
  if (!shared) return false;
  const id = new URLSearchParams(search).get('share_id');
  try {
    if (id && sessionStorage.getItem(TAKEN) === id) return true;
    if (id) sessionStorage.setItem(TAKEN, id);
  } catch {
    // No storage: at worst the box opens twice.
  }
  useShareIn.setState({ waiting: shared });
  return true;
}
