/** No look-alikes (0/O, 1/I), same alphabet as the database's _prize_code(). */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** One code like FW-7K2D-9QXA. */
export function prizeCode(random: (n: number) => Uint8Array = randomBytes): string {
  const b = random(8);
  const ch = (i: number) => ALPHABET[(b[i] ?? 0) % ALPHABET.length] ?? 'X';
  return `FW-${[0, 1, 2, 3].map(ch).join('')}-${[4, 5, 6, 7].map(ch).join('')}`;
}

/** One code per winner, one per line (what the reward forms prefill). */
export function prizeCodes(count: number, random?: (n: number) => Uint8Array): string {
  return Array.from({ length: Math.max(0, Math.min(100, count)) }, () => prizeCode(random)).join(
    '\n',
  );
}

function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}
