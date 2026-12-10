import { money } from './format';

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function esc(value: string) {
  return escape(String(value ?? ''));
}

const STYLE = `
  * { box-sizing: border-box; }
  body { font-family: Tajawal, 'Segoe UI', Tahoma, sans-serif; color: #14110e; background: #fff; margin: 0; padding: 28px; font-size: 13px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #c6a15b; padding-bottom: 14px; margin-bottom: 18px; }
  .brand { font-family: Amiri, serif; font-size: 24px; font-weight: 700; }
  .muted { color: #6b6357; }
  h2 { font-size: 18px; margin: 0 0 4px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0 18px; }
  th, td { border-bottom: 1px solid #e6dfd0; padding: 7px 6px; text-align: right; }
  th { background: #f7f2e7; font-weight: 700; }
  .num { text-align: left; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .totals { margin-inline-start: auto; width: 300px; margin-top: 6px; }
  .totals td { border: 0; padding: 5px 0; }
  .totals tr:last-child td { border-top: 1px solid #14110e; font-weight: 700; font-size: 15px; padding-top: 8px; }
  .foot { margin-top: 28px; border-top: 1px dashed #c6a15b; padding-top: 10px; font-size: 11px; color: #6b6357; display: flex; justify-content: space-between; }
  .badge { display: inline-block; border: 1px solid #c6a15b; color: #8a6a2c; border-radius: 999px; padding: 2px 10px; font-size: 11px; }
  h3 { font-size: 14px; margin: 18px 0 6px; }
  @media print { body { padding: 0; } }
`;

export function openPrint(title: string, shopName: string, body: string) {
  const popup = window.open('', '_blank', 'width=900,height=920');
  if (!popup) {
    window.alert('الرجاء السماح بالنوافذ المنبثقة للطباعة أو حفظ PDF.');
    return;
  }
  popup.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8" />
<title>${esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&family=Amiri:wght@700&display=swap" rel="stylesheet" />
<style>${STYLE}</style></head><body>
<div class="head">
  <div>
    <div class="brand">${esc(shopName)}</div>
    <div class="muted">${esc(title)}</div>
  </div>
  <div class="muted">${esc(new Date().toLocaleString('ar-EG-u-nu-latn'))}</div>
</div>
${body}
<div class="foot"><span>${esc(shopName)} — ${esc(title)}</span><span>صفحة 1</span></div>
<script>window.onload = function () { setTimeout(function () { window.print(); }, 500); };</script>
</body></html>`);
  popup.document.close();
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
