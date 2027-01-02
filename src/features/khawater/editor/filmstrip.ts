/** Small pictures from all along a video, one after the other, for the strip to cut it on. */
export function filmstrip(
  url: string,
  duration: number,
  count: number,
  onFrame: (index: number, picture: string) => void,
): () => void {
  const v = document.createElement('video');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let i = 0;
  const seek = () => {
    v.currentTime = (duration * (i + 0.5)) / count;
  };
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.onloadeddata = () => {
    const k = 96 / Math.max(1, v.videoHeight);
    canvas.width = Math.max(1, Math.round(v.videoWidth * k));
    canvas.height = 96;
    seek();
  };
  v.onseeked = () => {
    try {
      ctx?.drawImage(v, 0, 0, canvas.width, canvas.height);
      onFrame(i, canvas.toDataURL('image/jpeg', 0.6));
    } catch {
      // A strip without this picture still cuts.
    }
    i += 1;
    if (i < count) seek();
  };
  v.src = url;
  return () => {
    v.onseeked = null;
    v.onloadeddata = null;
    v.removeAttribute('src');
    v.load();
  };
}
