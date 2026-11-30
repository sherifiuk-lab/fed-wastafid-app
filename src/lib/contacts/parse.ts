import { normalizeEgyptianPhone, toLatinDigits } from '../phone';

export interface ContactCandidate {
  name: string;
  phone: string;
}

/** Keeps valid Egyptian mobiles only, first occurrence of each number wins. */
export function dedupeCandidates(
  list: readonly { name: string; phone: string }[],
): ContactCandidate[] {
  const seen = new Set<string>();
  const out: ContactCandidate[] = [];
  for (const item of list) {
    const phone = normalizeEgyptianPhone(item.phone);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    out.push({ name: item.name.trim().slice(0, 80), phone });
  }
  return out;
}

function decodeQuotedPrintable(value: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const hex = value.slice(i + 1, i + 3);
    if (value[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(Number.parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(value.charCodeAt(i));
    }
  }
  return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
}

function vcardValue(line: string): string {
  const colon = line.indexOf(':');
  if (colon === -1) return '';
  const meta = line.slice(0, colon).toUpperCase();
  const value = line.slice(colon + 1).trim();
  return meta.includes('ENCODING=QUOTED-PRINTABLE') ? decodeQuotedPrintable(value).trim() : value;
}

/** Parses a .vcf export (vCard 2.1/3.0/4.0, folded lines, quoted-printable names). */
export function parseVcf(text: string): { name: string; phone: string }[] {
  const unfolded = text.replace(/=\r?\n/g, '').replace(/\r?\n[ \t]/g, '');
  const result: { name: string; phone: string }[] = [];
  for (const card of unfolded.split(/BEGIN:VCARD/i).slice(1)) {
    const lines = card.split(/\r?\n/).map((l) => l.trim());
    const fn = lines.find((l) => /^FN[;:]/i.test(l));
    const n = lines.find((l) => /^N[;:]/i.test(l));
    const name =
      (fn ? vcardValue(fn) : '') ||
      (n ? vcardValue(n).split(';').filter(Boolean).reverse().join(' ').trim() : '');
    for (const tel of lines.filter((l) => /^(item\d+\.)?TEL[;:]/i.test(l))) {
      result.push({ name, phone: tel.slice(tel.indexOf(':') + 1).trim() });
    }
  }
  return result;
}

const NUMBER_IN_TEXT = /(?:\+?20|0020)?\s?0?1[0125][\d\s\-()]{8,13}/g;

/**
 * Parses free text pasted by the user, e.g. WhatsApp-exported lists:
 * "أحمد 01012345678", "+20 111 234 5678 - منى", one or several numbers per line.
 */
export function parsePastedNumbers(text: string): { name: string; phone: string }[] {
  const result: { name: string; phone: string }[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = toLatinDigits(rawLine).trim();
    if (!line) continue;
    const matches = line.match(NUMBER_IN_TEXT) ?? [];
    let name = line;
    for (const m of matches) name = name.replace(m, ' ');
    name = name
      .replace(/[+\d\-:،,•*()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    for (const m of matches) result.push({ name, phone: m });
  }
  return result;
}
