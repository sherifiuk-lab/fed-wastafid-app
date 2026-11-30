import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import arEG from './ar-EG.json';

export const defaultNS = 'translation';
export const resources = {
  'ar-EG': { translation: arEG },
} as const;

void i18n.use(initReactI18next).init({
  resources,
  lng: 'ar-EG',
  fallbackLng: 'ar-EG',
  defaultNS,
  interpolation: { escapeValue: false },
});

export default i18n;
