/** Egypt's 27 governorates (stored as plain Arabic names, ≤ 40 chars, in members.governorate). */
export const GOVERNORATES = [
  'القاهرة',
  'الجيزة',
  'الإسكندرية',
  'القليوبية',
  'الدقهلية',
  'الشرقية',
  'الغربية',
  'المنوفية',
  'البحيرة',
  'كفر الشيخ',
  'دمياط',
  'بورسعيد',
  'الإسماعيلية',
  'السويس',
  'الفيوم',
  'بني سويف',
  'المنيا',
  'أسيوط',
  'سوهاج',
  'قنا',
  'الأقصر',
  'أسوان',
  'البحر الأحمر',
  'الوادي الجديد',
  'مطروح',
  'شمال سيناء',
  'جنوب سيناء',
] as const;

export type Governorate = (typeof GOVERNORATES)[number];

/** Options for a select: the 27 governorates, plus a legacy stored value (e.g. "أخرى") so it is never lost. */
export function governorateOptions(current?: string | null): string[] {
  const list: string[] = [...GOVERNORATES];
  if (current && !list.includes(current)) list.push(current);
  return list;
}
