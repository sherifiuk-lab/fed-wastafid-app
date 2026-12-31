import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Android puts an app to sleep soon after it leaves the screen. This plugin (RadioPlugin.java)
 * keeps it awake while a station plays, with the station and «وقّف» in the notifications.
 * Browsers, and app versions without it, do what they can by themselves.
 */
interface RadioService {
  start: (o: { title: string; text: string; stop: string }) => Promise<void>;
  stop: () => Promise<void>;
  addListener: (event: 'stopped', fn: () => void) => Promise<PluginListenerHandle>;
}

const NAME = 'RadioService';
let plugin: RadioService | null = null;
let now: string | null = null;
let timer = 0;

/** The station on air, or null when it went quiet. `onStop`: «وقّف» was tapped. */
export function keepAlive(station: string | null, onStop: () => void): void {
  if (station === now || !Capacitor.isPluginAvailable(NAME)) return;
  now = station;
  if (!plugin) {
    plugin = registerPlugin<RadioService>(NAME);
    void plugin.addListener('stopped', onStop);
  }
  const service = plugin;
  window.clearTimeout(timer);
  if (station !== null) {
    void service
      .start({ title: station, text: 'فيد واستفيد · على الهوا', stop: 'وقّف' })
      .catch(() => undefined);
    return;
  }
  // Changing the station is a short silence: not worth putting the app to sleep for.
  timer = window.setTimeout(() => {
    void service.stop().catch(() => undefined);
  }, 1500);
}
