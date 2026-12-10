export function money(value: number, currency = 'ر.س') {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Math.round(value * 100) / 100);
  return `${formatted} ${currency}`;
}

export function number(value: number) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
}

export function formatDate(iso: string) {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('ar-EG-u-nu-latn', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function shortDate(iso: string) {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit' });
}

/** Normalize a local phone number into international digits for wa.me links. */
export function normalizePhone(phone: string, countryCode: string) {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith(countryCode)) return digits;
  if (digits.startsWith('0')) digits = digits.slice(1);
  return `${countryCode}${digits}`;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? '؟') + (parts[1]?.[0] ?? '');
}
