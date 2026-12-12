import { POS_PAYMENT_LABEL, type PosCatalog } from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import * as Print from 'expo-print';
import type { LocalSale } from './types';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ENTITIES[c]!);

/**
 * A 58 mm receipt. It goes through the system print service, so it reaches Bluetooth
 * thermal printers via their print-service app (RawBT and similar), Wi-Fi printers, or PDF.
 */
export function receiptHtml(sale: LocalSale, catalog: PosCatalog): string {
  const b = catalog.business;
  const isReturn = sale.body.kind === 'return';
  const rows = sale.lines
    .map(
      (l) =>
        `<tr><td>${esc(l.name)}<br><small>${number(l.qty)} × ${number(l.unitPrice)}${l.discount ? ` − ${number(l.discount)}` : ''}</small></td><td class="n">${number(Math.round(l.qty * l.unitPrice) - l.discount)}</td></tr>`,
    )
    .join('');
  const paid = sale.body.payments
    .map((p) => `<tr><td>${POS_PAYMENT_LABEL[p.method]}${p.currency === 'USD' ? ' (دولار)' : ''}</td><td class="n">${p.currency === 'USD' ? `$${p.amount}` : number(p.amount)}</td></tr>`)
    .join('');
  const when = new Date(sale.body.soldAt).toLocaleString('ar-SY', { dateStyle: 'short', timeStyle: 'short' });
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
    @page { size: 58mm auto; margin: 2mm; }
    body { font-family: sans-serif; width: 54mm; margin: 0 auto; font-size: 11px; color: #000; }
    h1 { font-size: 15px; text-align: center; margin: 0 0 2px; }
    .c { text-align: center; } table { width: 100%; border-collapse: collapse; }
    td { padding: 2px 0; vertical-align: top; } .n { text-align: left; white-space: nowrap; }
    hr { border: 0; border-top: 1px dashed #000; margin: 4px 0; } .big td { font-size: 14px; font-weight: bold; }
  </style></head><body>
    <h1>${esc(b.name)}</h1>
    ${b.address ? `<div class="c">${esc(b.address)}</div>` : ''}${b.phone ? `<div class="c">${esc(b.phone)}</div>` : ''}
    <hr><div class="c">${isReturn ? 'إشعار مرتجع' : 'فاتورة'} ${esc(sale.receiptNo)}${sale.number ? ` · رقم ${sale.number}` : ''}</div>
    <div class="c">${when} · ${esc(catalog.register.name)}</div>
    ${sale.partyName ? `<div class="c">الزبون: ${esc(sale.partyName)}</div>` : ''}
    <hr><table>${rows}</table><hr>
    <table>
      ${sale.discount ? `<tr><td>المجموع</td><td class="n">${number(sale.subtotal)}</td></tr><tr><td>الخصم</td><td class="n">${number(sale.discount)}</td></tr>` : ''}
      <tr class="big"><td>${isReturn ? 'المُعاد' : 'الإجمالي'}</td><td class="n">${money(sale.total)}</td></tr>
      ${paid}
      ${sale.change ? `<tr><td>الباقي</td><td class="n">${number(sale.change)}</td></tr>` : ''}
    </table><hr>
    <div class="c">شكراً لزيارتكم</div><div class="c"><small>داري — سلمية</small></div>
  </body></html>`;
}

export async function printReceipt(sale: LocalSale, catalog: PosCatalog): Promise<void> {
  await Print.printAsync({ html: receiptHtml(sale, catalog), width: 220 });
}
