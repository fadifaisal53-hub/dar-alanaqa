import type { Direction, Locale } from '@nexus/contracts';

/** Direction is derived from the locale, never stored separately (docs/04-ux.md §6.1). */
export function directionFor(locale: Locale): Direction {
  return locale === 'ar' ? 'rtl' : 'ltr';
}
