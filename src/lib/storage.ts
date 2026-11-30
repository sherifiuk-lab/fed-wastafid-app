import { Preferences } from '@capacitor/preferences';

/** Small JSON key/value store: Capacitor Preferences on device, localStorage on the web. */
export const storage = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const { value } = await Preferences.get({ key });
      return value ? (JSON.parse(value) as T) : null;
    } catch {
      return null;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    try {
      await Preferences.set({ key, value: JSON.stringify(value) });
    } catch {
      // Storage can be unavailable (private mode); the app keeps working in memory.
    }
  },
  async remove(key: string): Promise<void> {
    try {
      await Preferences.remove({ key });
    } catch {
      // ignore
    }
  },
};
