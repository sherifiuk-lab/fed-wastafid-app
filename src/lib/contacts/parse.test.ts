import { describe, expect, it } from 'vitest';
import { dedupeCandidates, parsePastedNumbers, parseVcf } from './parse';

describe('parseVcf', () => {
  it('reads names, several numbers and folded/QP lines', () => {
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;=D9=85=D9=86=D9=89;;;',
      'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D9=85=D9=86=D9=89',
      'TEL;CELL:+20 101 234 5678',
      'TEL;HOME:0223456789',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Hassan;Saeed;;;',
      'item1.TEL;type=CELL:0111 234',
      ' 5678',
      'END:VCARD',
    ].join('\r\n');
    expect(parseVcf(vcf)).toEqual([
      { name: 'منى', phone: '+20 101 234 5678' },
      { name: 'منى', phone: '0223456789' },
      { name: 'Saeed Hassan', phone: '0111 2345678' },
    ]);
  });
});

describe('parsePastedNumbers', () => {
  it('splits names from numbers in any common format', () => {
    const text =
      'أحمد 01012345678\n+20 111 234 5678 - منى\n٠١٢١٢٣٤٥٦٧٨\nكلام من غير رقم\n01512345678, 01098765432';
    expect(dedupeCandidates(parsePastedNumbers(text))).toEqual([
      { name: 'أحمد', phone: '01012345678' },
      { name: 'منى', phone: '01112345678' },
      { name: '', phone: '01212345678' },
      { name: '', phone: '01512345678' },
      { name: '', phone: '01098765432' },
    ]);
  });
});

describe('dedupeCandidates', () => {
  it('drops invalid and repeated numbers', () => {
    expect(
      dedupeCandidates([
        { name: 'a', phone: '01012345678' },
        { name: 'b', phone: '+201012345678' },
        { name: 'c', phone: '0223456789' },
      ]),
    ).toEqual([{ name: 'a', phone: '01012345678' }]);
  });
});
