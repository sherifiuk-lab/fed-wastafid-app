import { useTranslation } from 'react-i18next';

export function PlaceholderPage() {
  const { t } = useTranslation();
  return (
    <section className="ps-4 pe-4 pt-6">
      <h2 className="text-xl font-bold">{t('placeholder.title')}</h2>
      <p className="mt-2 text-base text-sub">{t('placeholder.body')}</p>
    </section>
  );
}
