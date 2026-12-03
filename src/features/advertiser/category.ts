import type { CategoryChoice } from '@/api/advertisers';

export const NO_CATEGORY: CategoryChoice = { id: null, newName: '' };
/** Picker value while «فئة تانية» is open (the typed name is in `newName`). */
export const OTHER = 'other';

/** What the server gets for a picker value («فئة تانية» with nothing typed counts as none). */
export const categoryForSave = (v: CategoryChoice): CategoryChoice =>
  v.id === OTHER ? { id: null, newName: v.newName.trim() } : { id: v.id, newName: '' };

export const hasCategory = (v: CategoryChoice) => {
  const c = categoryForSave(v);
  return Boolean(c.id) || c.newName.length > 0;
};
