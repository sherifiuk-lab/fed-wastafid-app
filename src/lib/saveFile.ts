import { Capacitor } from '@capacitor/core';

/** How it ended: in the phone's Downloads, or handed to the phone's own sheet. */
export type Saved = 'saved' | 'shared';
type Source = Blob | string;

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // An iPad says it is a Mac.
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      resolve((r.result as string).replace(/^[^,]*,/, ''));
    };
    r.onerror = () => {
      reject(new Error('read-failed'));
    };
    r.readAsDataURL(blob);
  });

/** «prize.png» → «prize-1767139200000.png»: a name of its own, so nothing is written over. */
const unique = (name: string) => name.replace(/(\.\w+)?$/, `-${String(Date.now())}$1`);

/** Writes it on the phone and gives back its address. An address is fetched by the phone itself. */
async function write(source: Source, path: string, place: 'downloads' | 'cache'): Promise<string> {
  const { Directory, Filesystem } = await import('@capacitor/filesystem');
  const directory = place === 'cache' ? Directory.Cache : Directory.ExternalStorage;
  if (typeof source === 'string')
    // The newer plugin needs a new APK; this one is already in every installed app.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    await Filesystem.downloadFile({ url: source, path, directory });
  else await Filesystem.writeFile({ path, directory, data: await base64(source) });
  return (await Filesystem.getUri({ path, directory })).uri;
}

async function shareNative(source: Source, name: string): Promise<void> {
  const uri = await write(source, unique(name), 'cache');
  const { Share } = await import('@capacitor/share');
  try {
    await Share.share({ files: [uri] });
  } catch (e) {
    // Closing the sheet without choosing is not a failure.
    if (!(e instanceof Error) || !/cancel/i.test(e.message)) throw e;
  }
}

function download(href: string, name: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}

/** The browser's share sheet; false when it can't take files. */
async function shareWeb(blob: Blob, name: string): Promise<boolean> {
  const files = [new File([blob], name, { type: blob.type })];
  if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files })) return false;
  try {
    await navigator.share({ files });
    return true;
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError';
  }
}

/**
 * Keeps a file on the phone. The app's WebView can neither download nor share by itself (the tap
 * does nothing, silently), so there it is written to Downloads; where that is refused (Android
 * 10 and older, iPhone) the phone's sheet opens. On the web the browser downloads it; Safari on an
 * iPhone keeps pictures from its share sheet.
 *
 * `source`: the file, or its address (a video is never read into memory); `webUrl`: on the web,
 * the same file from an address that downloads instead of playing.
 */
export async function saveFile(source: Source, name: string, webUrl?: string): Promise<Saved> {
  if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() === 'android') {
      try {
        await write(source, `Download/${unique(name)}`, 'downloads');
        return 'saved';
      } catch {
        // Not allowed to write there: the sheet.
      }
    }
    await shareNative(source, name);
    return 'shared';
  }
  if (typeof source === 'string') {
    download(webUrl ?? source, name);
    return 'saved';
  }
  if (isIos() && (await shareWeb(source, name))) return 'shared';
  const url = URL.createObjectURL(source);
  download(url, name);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
  return 'saved';
}

/** Sends a picture to WhatsApp and the like; saved instead where nothing can take it. */
export async function shareFile(blob: Blob, name: string): Promise<Saved> {
  if (Capacitor.isNativePlatform()) {
    await shareNative(blob, name);
    return 'shared';
  }
  return (await shareWeb(blob, name)) ? 'shared' : saveFile(blob, name);
}
