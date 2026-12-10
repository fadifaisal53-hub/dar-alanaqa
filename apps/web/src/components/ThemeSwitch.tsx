import { Moon, Sun } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { toggleTheme, useTheme } from '@/lib/theme';
import { cx } from './ui';

export function ThemeSwitch({ className }: { className?: string }) {
  const t = useT();
  const theme = useTheme();
  const dark = theme === 'dark';
  const label = dark ? t('theme.toLight') : t('theme.toDark');

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={cx(
        'grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-soft transition-colors hover:border-line-strong hover:bg-raised hover:text-ink',
        className,
      )}
    >
      {dark ? (
        <Sun className="size-[17px]" aria-hidden="true" />
      ) : (
        <Moon className="size-[17px]" aria-hidden="true" />
      )}
    </button>
  );
}
