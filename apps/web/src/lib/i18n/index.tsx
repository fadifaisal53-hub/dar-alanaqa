import { useEffect, type ReactNode } from 'react';
import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import type { Direction, Locale } from '@nexus/contracts';
import { getDb, useDb } from '../store';
import { directionFor } from '../direction';
import { en, type TranslationKey } from './en';
import { ar } from './ar';

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: getDb().settings.locale,
  fallbackLng: 'en',
  supportedLngs: ['en', 'ar'],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

/** Keeps <html lang/dir> and the density attribute in sync with stored settings. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const settings = useDb().settings;
  const { locale, density } = settings;

  useEffect(() => {
    if (i18n.language !== locale) void i18n.changeLanguage(locale);
    const root = document.documentElement;
    root.lang = locale;
    root.dir = directionFor(locale);
    root.dataset.density = density;
  }, [locale, density]);

  return <>{children}</>;
}

export function useLocale(): Locale {
  return useDb().settings.locale;
}

export function useDir(): Direction {
  return directionFor(useLocale());
}

/**
 * Typed translator. Interpolation values are passed as `{ name: value }`.
 * Missing keys fall back to English and are visible as English text, never as a raw key.
 */
export function useT(): (key: TranslationKey, vars?: Record<string, string | number>) => string {
  const { t } = useTranslation();
  return (key, vars) => (vars ? t(key as string, vars) : t(key as string)) as string;
}
