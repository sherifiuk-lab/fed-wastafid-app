/** 🧹 «نضّفها»: tidy a post without changing what it says (no AI, runs on the phone). */
export function tidyText(input: string): string {
  return (
    input
      .replace(/\r\n?/g, '\n')
      // Tatweel and letters stretched more than three times: «حلووووو» → «حلووو».
      .replace(/ـ+/g, '')
      .replace(/(\p{L})\1{3,}/gu, '$1$1$1')
      // The same mark many times: «!!!!!» → «!!».
      .replace(/([!؟?.،,])\1{2,}/g, '$1$1')
      // No space before a mark, one space after it.
      .replace(/[ \t]+([!؟?.،,؛:])/g, '$1')
      .replace(/([،,؛])(?=\S)/g, '$1 ')
      // One space between words; trim each line; at most one empty line.
      .replace(/[ \t]{2,}/g, ' ')
      .split('\n')
      .map((l) => l.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

const HINTS: [RegExp, string][] = [
  [/شاي|قهوة|نسكافيه/, '☕'],
  [/ماما|أمي|امي|بابا|أبويا|ابويا|أهلي/, '🤍'],
  [/الحمد لله|الحمدلله|يارب|يا رب|ربنا|دعاء|ادعوا/, '🙏'],
  [/حب|بحبك|حبيبي|حبيبتي/, '❤️'],
  [/صباح|الصبح/, '🌞'],
  [/ليل|مساء|بالليل|نوم/, '🌙'],
  [/ضحك|هههه|😂/, '😂'],
  [/مبروك|نجاح|نجحت|فرحان|فرحانة/, '🎉'],
  [/شغل|مذاكرة|امتحان|تعب/, '💪'],
  [/زعلان|حزين|وحشني|وحشتني/, '🥺'],
  [/ورد|ربيع|جميل|حلو/, '🌸'],
  [/بحر|سفر|مصيف/, '🌊'],
];

/** Emoji that fit the words already written (at most four, none already in the text). */
export function suggestEmoji(text: string): string[] {
  const out: string[] = [];
  for (const [re, e] of HINTS) {
    if (re.test(text) && !text.includes(e) && !out.includes(e)) out.push(e);
    if (out.length === 4) break;
  }
  return out;
}
