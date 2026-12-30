const JOINED = /^(عبد|أبو|ابو|أم|ام|بنت|ابن)$/;

/** «عبد الرحمن محمد علي» → «عبد الرحمن محمد»: the first two names, a joined one counted once. */
export function twoNames(name: string): string {
  const words = name.trim().split(/\s+/);
  let end = 0;
  for (let n = 0; n < 2 && end < words.length; n++) {
    end += JOINED.test(words[end] ?? '') && end + 1 < words.length ? 2 : 1;
  }
  return words.slice(0, end).join(' ');
}
