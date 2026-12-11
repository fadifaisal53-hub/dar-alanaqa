import { money } from './format';

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function esc(value: string) {
  return escape(String(value ?? ''));
}

export interface PrintJob {
  title: string;
  shop: string;
  body: string;
}

/*
 * The sheet is drawn inside the app by PrintHost, so the user never leaves
 * the WebView and always has a back button. The popup used to hand the page
 * to another app, which closed the shop screen.
 */
let listener: ((job: PrintJob | null) => void) | null = null;

export function subscribePrint(handler: (job: PrintJob | null) => void): () => void {
  listener = handler;
  return () => {
    if (listener === handler) listener = null;
  };
}

export function openPrint(title: string, shopName: string, body: string) {
  if (!listener) {
    window.alert('تعذر فتح صفحة الطباعة. افتحي الصفحة من جديد.');
    return;
  }
  listener({ title, shop: shopName, body });
}

export function closePrint() {
  listener?.(null);
}

export function docLine(label: string, value: string) {
  return `<tr><td class="muted">${esc(label)}</td><td class="num">${esc(value)}</td></tr>`;
}

export function table(headers: string[], rows: string[][]) {
  return `<table><thead><tr>${headers
    .map((header) => `<th>${esc(header)}</th>`)
    .join('')}</tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr>${row
          .map((cell, index) => `<td class="${index > 0 ? 'num' : ''}">${esc(cell)}</td>`)
          .join('')}</tr>`,
    )
    .join('')}</tbody></table>`;
}

export function totals(rows: { label: string; value: number }[], currency: string) {
  return `<table class="totals"><tbody>${rows
    .map(
      (row) =>
        `<tr><td>${esc(row.label)}</td><td class="num">${esc(money(row.value, currency))}</td></tr>`,
    )
    .join('')}</tbody></table>`;
}

export function heading(text: string) {
  return `<h3>${esc(text)}</h3>`;
}
