/** «أضف حالة» from elsewhere on «الرئيسية»: straight from the tap, as phones want for files. */
let open: (() => void) | null = null;

export function setStoryPicker(fn: (() => void) | null): void {
  open = fn;
}

export function pickStory(): void {
  open?.();
}
