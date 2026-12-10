import { useMemo } from 'react';
import type { Locale, UserPreferences } from '@nexus/contracts';
import { useDb } from './store';

function numberLocale(locale: Locale, numerals: UserPreferences['numerals']): string {
  if (numerals === 'arabic_indic') {
    return locale === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US-u-nu-arab';
  }
  return locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';
}

function localeTag(locale: Locale): string {
  return locale === 'ar' ? 'ar-u-ca-gregory' : 'en-GB';
}

/** Locale-aware formatting that follows the numerals preference (docs/04-ux.md §6.5). */
export function useFormat() {
  const { locale, numerals } = useDb().settings;

  return useMemo(() => {
    const nf = new Intl.NumberFormat(numberLocale(locale, numerals));
    const df = new Intl.DateTimeFormat(localeTag(locale), { dateStyle: 'medium' });
    const dtf = new Intl.DateTimeFormat(localeTag(locale), {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const rtf = new Intl.RelativeTimeFormat(locale === 'ar' ? 'ar' : 'en', { numeric: 'auto' });

    return {
      n: (value: number) => nf.format(value),
      date: (iso: string) => df.format(new Date(iso)),
      dateTime: (iso: string) => dtf.format(new Date(iso)),
      relative: (iso: string) => {
        const deltaMs = new Date(iso).getTime() - Date.now();
        const absolute = Math.abs(deltaMs);
        const minute = 60_000;
        const hour = 60 * minute;
        const day = 24 * hour;
        if (absolute < minute) return rtf.format(Math.round(deltaMs / 1000), 'second');
        if (absolute < hour) return rtf.format(Math.round(deltaMs / minute), 'minute');
        if (absolute < day) return rtf.format(Math.round(deltaMs / hour), 'hour');
        return rtf.format(Math.round(deltaMs / day), 'day');
      },
    };
  }, [locale, numerals]);
}
