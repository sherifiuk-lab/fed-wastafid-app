const egp = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

/** Piasters → «125.5». */
export const money = (piasters: number) => egp.format(piasters / 100);

export const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString('ar-EG-u-nu-latn', {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'long',
  });
