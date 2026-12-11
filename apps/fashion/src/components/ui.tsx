import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type ReactNode,
} from 'react';
import { X } from 'lucide-react';

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(' ');

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('card p-4', className)}>{children}</div>;
}

type Variant = 'primary' | 'gold' | 'ghost' | 'soft' | 'danger';

export function Button({
  variant = 'primary',
  size,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'lg' }) {
  return (
    <button
      className={cx('btn', `btn-${variant}`, size === 'lg' && 'btn-lg', className)}
      {...props}
    />
  );
}

export function Field({
  label,
  children,
  hint,
  className,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <label className={cx('field min-w-0', className)}>
      <span>{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted font-normal">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx('input', className)} {...props} />;
}

/**
 * A number field that keeps the text the user types. A plain number input
 * dropped the dot, so amounts such as 12.50 could not be written.
 */
export function NumberInput({
  value,
  onValueChange,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number;
  onValueChange: (value: number) => void;
}) {
  const [text, setText] = useState(() => (value ? String(value) : ''));
  const last = useRef(value);

  /* A quick button outside (كامل المبلغ) must show its number here. */
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(value ? String(value) : '');
    }
  }, [value]);

  /* Latin digits, one dot, nothing else. Arabic digits are accepted too. */
  const clean = (raw: string) => {
    const latin = raw
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[،٫,]/g, '.')
      .replace(/[^\d.]/g, '');
    const [head, ...rest] = latin.split('.');
    return rest.length > 0 ? `${head}.${rest.join('')}` : head;
  };

  return (
    <input
      className={cx('input', className)}
      type="text"
      inputMode="decimal"
      dir="ltr"
      {...props}
      value={text}
      onChange={(event) => {
        const next = clean(event.target.value);
        setText(next);
        const parsed = next === '' || next === '.' ? 0 : Number(next);
        last.current = parsed;
        onValueChange(Number.isFinite(parsed) ? parsed : 0);
      }}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx('input', className)} {...props}>
      {children}
    </select>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <button
        aria-label="إغلاق"
        onClick={onClose}
        className="absolute inset-0 bg-ink/60 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          'rise relative w-full bg-cream rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto shadow-2xl border border-sand',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md',
        )}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-cream/95 backdrop-blur px-4 py-3 border-b border-sand">
          <h2 className="font-display text-xl">{title}</h2>
          <button
            onClick={onClose}
            className="grid place-items-center size-9 rounded-full bg-cream-2 text-ink"
            aria-label="إغلاق"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-4 space-y-4">{children}</div>
        {footer ? (
          <div className="sticky bottom-0 bg-cream/95 backdrop-blur border-t border-sand p-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = 'ink',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'ink' | 'gold' | 'ok' | 'bad';
}) {
  const color =
    tone === 'gold'
      ? 'text-gold-deep'
      : tone === 'ok'
        ? 'text-ok'
        : tone === 'bad'
          ? 'text-bad'
          : 'text-ink';
  return (
    <div className="rounded-2xl border border-sand bg-white/70 p-3">
      <div className="text-[0.72rem] text-muted font-semibold">{label}</div>
      <div className={cx('mt-1 font-bold text-[0.95rem] leading-tight whitespace-nowrap', color)}>
        {value}
      </div>
      {hint ? <div className="mt-0.5 text-[0.68rem] text-muted">{hint}</div> : null}
    </div>
  );
}

export function SectionTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-2">
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-2xl leading-tight">{title}</h2>
        {subtitle ? (
          <p className="mt-0.5 text-[0.8rem] leading-relaxed text-muted">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-sand bg-white/50 p-6 text-center text-sm text-muted">
      {text}
    </div>
  );
}

export function Bars({
  data,
  format,
}: {
  data: { label: string; value: number }[];
  format?: (value: number) => string;
}) {
  const max = Math.max(...data.map((item) => item.value), 1);
  return (
    <div className="flex items-stretch justify-between gap-2 h-36">
      {data.map((item) => (
        <div key={item.label} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
          <span className="text-[0.6rem] text-muted tabular-nums">
            {item.value > 0 ? (format ? format(item.value) : item.value) : ''}
          </span>
          <div className="w-full flex-1 flex flex-col justify-end">
            <div
              className="w-full rounded-t-md bg-gradient-to-t from-gold-deep/70 to-gold"
              style={{ height: `${Math.max(4, (item.value / max) * 100)}%` }}
              title={format ? format(item.value) : String(item.value)}
            />
          </div>
          <span className="text-[0.62rem] text-muted truncate max-w-full">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

const ToastContext = createContext<(message: string, tone?: 'ok' | 'bad') => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'bad' } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={(message, tone = 'ok') => setToast({ message, tone })}>
      {children}
      {toast ? (
        <div className="fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4 pointer-events-none">
          <div
            className={cx(
              'rise rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-xl border',
              toast.tone === 'ok'
                ? 'bg-ink text-cream border-gold/40'
                : 'bg-[#fbeae6] text-bad border-[#f0cfc7]',
            )}
          >
            {toast.message}
          </div>
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  okLabel?: string;
}

const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>(
  () => Promise.resolve(false),
);

/**
 * window.confirm freezes or does nothing inside the Android WebView, so every
 * question is drawn by the app itself.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<{
    options: ConfirmOptions;
    answer: (value: boolean) => void;
  } | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((answer) => setRequest({ options, answer })),
    [],
  );

  const settle = (value: boolean) => {
    request?.answer(value);
    setRequest(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={!!request}
        onClose={() => settle(false)}
        title={request?.options.title ?? 'تأكيد'}
        footer={
          <div className="flex gap-2">
            <Button variant="soft" className="flex-1" onClick={() => settle(false)}>
              إلغاء
            </Button>
            <Button variant="danger" className="flex-1" onClick={() => settle(true)}>
              {request?.options.okLabel ?? 'نعم، تابع'}
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed">{request?.options.message}</p>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
