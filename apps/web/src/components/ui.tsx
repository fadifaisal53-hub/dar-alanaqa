import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as RadixTabs from '@radix-ui/react-tabs';
import { X } from 'lucide-react';
import type { CapabilityStatus } from '@nexus/contracts';
import { useDir, useT } from '@/lib/i18n';
import type { TranslationKey } from '@/lib/i18n/en';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/* ---------------------------------------------------------------- buttons -- */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export function buttonStyles(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md'): string {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-full font-medium select-none transition-all duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none';
  const sizing =
    size === 'sm'
      ? 'h-8 px-4 text-[12.5px]'
      : size === 'lg'
        ? 'h-12 px-6 text-[14px]'
        : 'h-9 px-5 text-[13px]';
  const variants: Record<ButtonVariant, string> = {
    primary:
      'border border-transparent bg-accent text-on-accent shadow-inset hover:brightness-[1.05]',
    secondary:
      'border border-line-strong/40 bg-surface text-ink shadow-inset hover:bg-raised',
    ghost: 'border border-transparent bg-transparent text-ink-soft hover:bg-raised hover:text-ink',
    danger: 'border border-danger/40 bg-danger-soft text-danger shadow-inset hover:bg-danger/15',
  };
  return cx(base, sizing, variants[variant]);
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={cx(buttonStyles(variant, size), className)} {...rest} />;
}

/* ------------------------------------------------------------- status pill -- */

const statusTone: Record<CapabilityStatus, string> = {
  AVAILABLE: 'border-ok/30 bg-ok-soft text-ok',
  PROTOTYPE: 'border-accent/30 bg-accent-soft text-accent',
  PLANNED: 'border-line bg-raised text-ink-soft',
  REQUIRES_PROVIDER: 'border-warn/30 bg-warn-soft text-warn',
  UNAVAILABLE: 'border-danger/30 bg-danger-soft text-danger',
};

const statusDot: Record<CapabilityStatus, string> = {
  AVAILABLE: 'bg-ok',
  PROTOTYPE: 'bg-accent',
  PLANNED: 'bg-ink-faint',
  REQUIRES_PROVIDER: 'bg-warn',
  UNAVAILABLE: 'bg-danger',
};

export function StatusPill({
  status,
  className,
}: {
  status: CapabilityStatus;
  className?: string;
}) {
  const t = useT();
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        statusTone[status],
        className,
      )}
    >
      <span aria-hidden="true" className={cx('size-1.5 rounded-full', statusDot[status])} />
      {t(('status.' + status) as TranslationKey)}
    </span>
  );
}

/* ------------------------------------------------------------------ layout -- */

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section
      className={cx(
        'rounded-[var(--radius-container)] border border-line bg-surface shadow-card',
        className,
      )}
    >
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-6 pb-8">
      <div className="min-w-0 space-y-2">
        {eyebrow ? (
          <p className="text-[11px] font-medium text-accent">{eyebrow}</p>
        ) : null}
        <h1 className="text-[30px] leading-[1.1] font-medium tracking-[-0.01em] text-ink sm:text-[38px]">
          {title}
        </h1>
        {description ? (
          <p className="max-w-[64ch] text-[14px] leading-relaxed text-ink-soft">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 pb-3">
      <h2 className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">{children}</h2>
      {hint ? <span className="text-[11.5px] text-ink-faint">{hint}</span> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-[var(--radius-container)] border border-line bg-raised/40 px-6 py-9">
      {icon ? (
        <div className="grid size-10 place-items-center rounded-[var(--radius-card)] border border-line bg-surface text-accent">
          {icon}
        </div>
      ) : null}
      <div className="space-y-1.5">
        <h3 className="text-[15px] font-medium text-ink">{title}</h3>
        <p className="max-w-[56ch] text-[13px] leading-relaxed text-ink-soft">{body}</p>
      </div>
      {action}
    </div>
  );
}

export function Callout({
  tone = 'info',
  title,
  children,
  id,
}: {
  tone?: 'info' | 'warn' | 'danger';
  title: string;
  children: ReactNode;
  id?: string;
}) {
  const tones = {
    info: 'border-line bg-raised/50',
    warn: 'border-warn/30 bg-warn-soft',
    danger: 'border-danger/30 bg-danger-soft',
  } as const;
  return (
    <div id={id} className={cx('rounded-[var(--radius-card)] border px-5 py-4', tones[tone])}>
      <p className="text-[13px] font-medium text-ink">{title}</p>
      <div className="pt-1 text-[13px] leading-relaxed text-ink-soft">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ fields -- */

const fieldBase =
  'w-full rounded-full border border-line bg-surface text-[13.5px] text-ink placeholder:text-ink-faint transition-all duration-150 focus:border-accent focus:ring-4 focus:ring-accent/12 focus:outline-none disabled:opacity-50';

export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="block text-[12.5px] font-medium text-ink-soft">
        {label}
      </label>
      {children}
      {hint ? <p className="text-[11.5px] leading-relaxed text-ink-faint">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(fieldBase, 'h-10 px-4', className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(
        'w-full rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3 text-[13.5px] text-ink placeholder:text-ink-faint transition-all duration-150 focus:border-accent focus:ring-4 focus:ring-accent/12 focus:outline-none disabled:opacity-50 leading-relaxed',
        className,
      )}
      {...rest}
    />
  );
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(fieldBase, 'h-10 px-4', className)} {...rest} />;
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  describedBy,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors',
        checked ? 'border-accent bg-accent' : 'border-line-strong bg-raised',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          'block size-4 rounded-full bg-surface shadow-sm transition-all duration-200',
          checked ? 'ms-auto' : 'me-auto',
        )}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  disabled,
}: {
  value: T;
  onChange: (next: T) => void;
  options: Array<{ value: T; label: string }>;
  ariaLabel: string;
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap gap-1 rounded-full border border-line bg-raised p-1"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cx(
              'h-8 rounded-full px-4 text-[12.5px] font-medium transition-all',
              active
                ? 'bg-surface text-ink shadow-inset'
                : 'text-ink-soft hover:text-ink',
              disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------- tabs -- */

export function Tabs({
  value,
  onValueChange,
  items,
  children,
}: {
  value: string;
  onValueChange: (next: string) => void;
  items: Array<{ value: string; label: string }>;
  children: ReactNode;
}) {
  const dir = useDir();
  return (
    <RadixTabs.Root value={value} onValueChange={onValueChange} dir={dir}>
      <RadixTabs.List className="flex flex-wrap gap-1 border-b border-line">
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.value}
            value={item.value}
            className="-mb-px rounded-t-lg border-b-2 border-transparent px-4 py-2.5 text-[13px] font-medium text-ink-soft transition-colors hover:text-ink data-[state=active]:border-accent data-[state=active]:text-ink"
          >
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {children}
    </RadixTabs.Root>
  );
}

export function TabPanel({ value, children }: { value: string; children: ReactNode }) {
  return (
    <RadixTabs.Content value={value} className="pt-6 focus-visible:outline-none">
      {children}
    </RadixTabs.Content>
  );
}

/* ------------------------------------------------------------------- modal -- */

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const t = useT();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-canvas/75 backdrop-blur-md" />
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4">
          <Dialog.Content className="pointer-events-auto w-full max-w-[560px] rounded-[var(--radius-container)] border border-line bg-surface p-7 shadow-pop">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <Dialog.Title className="text-[17px] font-medium text-ink">{title}</Dialog.Title>
                {description ? (
                  <Dialog.Description className="text-[13px] leading-relaxed text-ink-soft">
                    {description}
                  </Dialog.Description>
                ) : null}
              </div>
              <Dialog.Close
                aria-label={t('common.close')}
                className="rounded-full p-1.5 text-ink-faint transition-colors hover:bg-raised hover:text-ink"
              >
                <X className="size-4" />
              </Dialog.Close>
            </div>
            {children ? <div className="pt-5">{children}</div> : null}
            {footer ? <div className="flex flex-wrap justify-end gap-2 pt-6">{footer}</div> : null}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}