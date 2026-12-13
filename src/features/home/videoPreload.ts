/** How much of a strip video the browser may fetch before it plays. */
export function videoPreload({
  current,
  playing,
  upNext,
}: {
  current: boolean;
  playing: boolean;
  upNext: boolean;
}): 'auto' | 'metadata' | 'none' {
  if (current && playing) return 'auto';
  return upNext ? 'metadata' : 'none';
}
