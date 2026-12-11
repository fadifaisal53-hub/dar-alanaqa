import { Capacitor, registerPlugin } from '@capacitor/core';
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

/** One HTML page with its own styles, so the print dialog shows the same sheet. */
export function buildSheetHtml(job: PrintJob, stamp: string): string {
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(job.shop)} — ${esc(job.title)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 8px; font-family: "Segoe UI", Tahoma, Arial, sans-serif; color: #14110e; background: #fff; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 2px solid #c6a15b; padding-bottom: 10px; margin-bottom: 14px; }
  .brand { font-size: 22px; font-weight: 700; }
  .meta { font-size: 12px; color: #6b6257; }
  h2 { font-size: 18px; margin: 0 0 4px; }
  h3 { font-size: 15px; margin: 14px 0 4px; }
  p { margin: 4px 0; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 16px; }
  th, td { border: 1px solid #d9cfbc; padding: 6px 8px; text-align: right; font-size: 13px; vertical-align: top; }
  thead th { background: #f7f2e7; font-weight: 700; }
  td.num { text-align: left; white-space: nowrap; }
  .muted { color: #6b6257; }
  .totals { width: 60%; margin-inline-start: auto; }
  .totals td { border: 0; border-bottom: 1px solid #e6dfd0; }
  .totals tr:last-child td { border-top: 1px solid #14110e; border-bottom: 0; font-weight: 700; }
  .foot { display: flex; justify-content: space-between; margin-top: 20px; border-top: 1px dashed #c6a15b; padding-top: 8px; font-size: 11px; color: #6b6257; }
  @page { margin: 12mm; }
</style></head>
<body>
  <div class="head">
    <div><div class="brand">${esc(job.shop)}</div><div class="meta">${esc(job.title)}</div></div>
    <div class="meta">${esc(stamp)}</div>
  </div>
  ${job.body}
  <div class="foot">
    <span>${esc(job.shop)} — ${esc(job.title)}</span>
    <span>${esc(stamp)}</span>
  </div>
</body></html>`;
}

interface PrinterPlugin {
  print(options: { html: string }): Promise<void>;
}

/* Native print lives in android/app/src/main/java/.../PrintPlugin.java. */
const Printer = registerPlugin<PrinterPlugin>('Printer');

/**
 * Android WebView has no working window.print(), so the phone draws the sheet
 * in a hidden WebView and opens the system print dialog (which also saves a
 * PDF). The browser build still uses window.print().
 */
export async function printSheet(job: PrintJob, stamp: string): Promise<void> {
  const html = buildSheetHtml(job, stamp);
  if (Capacitor.isNativePlatform()) {
    await Printer.print({ html });
    return;
  }
  window.print();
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
