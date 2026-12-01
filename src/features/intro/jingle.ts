/**
 * Launch jingle, synthesised with Web Audio (no file to download, our own composition).
 * Each note lands on a beat of the intro animation (src/features/intro/intro.css):
 *   0 ms     soft "pop" as the gift appears
 *   620 ms   rising blip as the lid hops
 *   820 ms   two bright plucks as the bow opens
 *   1200 ms  three chimes, one per spark
 *   1500 ms  a warm C-major chord as the name rises
 * Returns a stop function that fades it out.
 */
export function playIntroJingle(): () => void {
  // Old Safari only has the prefixed constructor; the types don't know it can be missing.
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctx = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctx) return () => undefined;

  let ctx: AudioContext;
  try {
    ctx = new Ctx();
  } catch {
    return () => undefined;
  }
  // Browsers start it suspended until a user gesture; the installed app may play at once.
  void ctx.resume().catch(() => undefined);

  const master = ctx.createGain();
  master.gain.value = 0.22;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  const t0 = ctx.currentTime + 0.05;

  const tone = (
    at: number,
    freq: number,
    dur: number,
    {
      type = 'sine',
      gain = 0.5,
      glideTo,
    }: { type?: OscillatorType; gain?: number; glideTo?: number } = {},
  ) => {
    const start = t0 + at / 1000;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + dur * 0.8);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(env).connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  };
  /** Bell: a sine plus a quiet octave-and-a-fifth partial. */
  const bell = (at: number, freq: number, dur = 0.9, gain = 0.32) => {
    tone(at, freq, dur, { gain });
    tone(at, freq * 3, dur * 0.5, { gain: gain * 0.18 });
  };

  tone(0, 196, 0.22, { type: 'sine', gain: 0.55, glideTo: 392 }); // pop
  tone(620, 330, 0.18, { type: 'triangle', gain: 0.3, glideTo: 660 }); // lid hop
  tone(820, 392, 0.28, { type: 'triangle', gain: 0.38 }); // bow: G4
  tone(950, 523.25, 0.34, { type: 'triangle', gain: 0.38 }); // bow: C5
  bell(1200, 1318.5); // sparks: E6
  bell(1320, 1568); // G6
  bell(1440, 2093); // C7
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    tone(1500 + i * 45, f, 1.6, { type: 'sine', gain: 0.22 }); // chord: C5 E5 G5 C6
    tone(1500 + i * 45, f / 2, 1.4, { type: 'triangle', gain: 0.08 });
  });

  return () => {
    try {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0.0001, now + 0.35);
      window.setTimeout(() => void ctx.close().catch(() => undefined), 500);
    } catch {
      // already closed
    }
  };
}
