// =============================================================================
// ÇEKİ LİSTESİ kâğıdı (saf; `pickListDoc.test.ts`) — masaüstü
// `Electron/src/pages/Operations/SackContentEdit/PickListPrintDialog.tsx` print-area'sının
// HTML ikizi (kolonlar, metinler, toplam satırı ve sayı biçimi AYNI).
// Çalışma kağıdıdır (resmi/donmuş belge değil). Satırlar ve Çeki Listesi No SUNUCUDAN
// (`POST /sack-search/pick-list/print` → `snapshot` + `manifestNo`); numara burada üretilmez,
// geldiği gibi basılır. Toplamlar masaüstüyle aynı kuralla snapshot satırlarından toplanır.
// Not ve iz ayrı opt-in'dir (varsayılan kapalı; tek kutuya bindirilmez).
// =============================================================================
import dayjs from 'dayjs';
import type { PickListPrint, PickListRow } from '../../../services/sackDocs.service';
import { tagTextColor } from './sackOps';

export interface PickListOptions {
  withNotes: boolean;
  withTags: boolean;
}

const STATUS_LABEL: Record<'PLANNED' | 'DISPATCHED', string> = { PLANNED: 'Planlı Sevkiyat', DISPATCHED: 'Sevk Edildi' };

/** Masaüstü `fmtM`: binlik grup yok, en çok 1 ondalık. */
export const fmtM = (n: number): string => n.toLocaleString('tr-TR', { useGrouping: false, maximumFractionDigits: 1 });

export const escHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Seçenek kutularının görünürlüğü: notu / izi OLAN çuval yoksa kutu çizilmez (masaüstü). */
export function pickListOptionCounts(rows: readonly Pick<PickListRow, 'notes' | 'tags'>[]): { notedCount: number; taggedCount: number } {
  return {
    notedCount: rows.filter((r) => !!r.notes).length,
    taggedCount: rows.filter((r) => (r.tags?.length ?? 0) > 0).length,
  };
}

/** Kâğıdın üst bilgi satırı ve toplamları — masaüstü diyaloğuyla aynı. */
export function pickListTotals(rows: readonly PickListRow[]) {
  const totalQty = rows.reduce((a, r) => a + r.totalQty, 0);
  const totalKg = rows.reduce((a, r) => a + (r.weightKg ?? 0), 0);
  const totalRolls = rows.reduce((a, r) => a + r.rollCount, 0);
  const customers = [...new Set(rows.map((r) => r.customer?.name).filter((n): n is string => !!n))];
  return { totalQty, totalKg, totalRolls, customers };
}

function locText(r: PickListRow): string {
  return r.shipment ? `${STATUS_LABEL[r.shipment.status] ?? r.shipment.status} · ${r.shipment.shipmentNo}` : 'Depoda';
}

function contentCell(r: PickListRow, o: PickListOptions): string {
  const lines = r.contents.map(
    (c) =>
      `<div>${escHtml(c.itemName)}${c.colorName ? ` · ${escHtml(c.colorName)}` : ''}${c.width ? ` · ${c.width} cm` : ''} — ${fmtM(c.qty)} m (${c.rollCount})</div>`,
  );
  if (r.swatchCount > 0) lines.push(`<div class="muted">${r.swatchCount} kartela</div>`);
  if (o.withNotes && r.notes) lines.push(`<div class="note">Not: ${escHtml(r.notes)}</div>`);
  if (o.withTags && (r.tags?.length ?? 0) > 0) {
    const chips = r.tags!.map((t) => `<span class="tag" style="background:${escHtml(t.hex)};color:${tagTextColor(t.hex)}">${escHtml(t.name)}</span>`);
    lines.push(`<div class="tags"><strong>İz:</strong> ${chips.join(' ')}</div>`);
  }
  return lines.join('');
}

const CSS = `
  @page { size: A4 portrait; margin: 12mm; }
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  html, body { background: #fff; }
  body { font-family: Arial, "Helvetica Neue", sans-serif; font-size: 11px; color: #111; margin: 0; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .title { font-size: 15px; font-weight: 700; }
  .no { font-size: 10px; color: #555; text-align: right; }
  .no b { font-family: ui-monospace, Menlo, monospace; color: #111; }
  .meta { font-size: 10px; color: #555; margin: 2px 0 8px; }
  table { border-collapse: collapse; width: 100%; }
  th { text-align: left; border-bottom: 2px solid #555; padding: 3px 6px 3px 0; }
  td { border-bottom: 1px solid #ccc; padding: 5px 6px 5px 0; vertical-align: top; }
  .num { text-align: right; }
  .box { display: inline-block; width: 14px; height: 14px; border: 2px solid #444; border-radius: 2px; }
  .code { font-family: ui-monospace, Menlo, monospace; font-size: 13px; font-weight: 700; }
  .muted { color: #666; }
  .note { margin-top: 3px; border-left: 2px solid #777; padding-left: 5px; font-weight: 600; white-space: pre-wrap; word-break: break-word; }
  .tags { margin-top: 3px; }
  .tag { border-radius: 3px; padding: 1px 4px; font-size: 10px; font-weight: 700; }
  tfoot td { border-top: 2px solid #555; border-bottom: none; font-weight: 700; }
`;

/** Basım kaydından (snapshot + CL no) tam HTML — `printHtml` ile basılır (yazıcı ya da PDF). */
export function buildPickListHtml(print: Pick<PickListPrint, 'manifestNo' | 'snapshot'>, o: PickListOptions, now: Date = new Date()): string {
  const rows = print.snapshot;
  const t = pickListTotals(rows);
  const meta = [
    t.customers.join(', '),
    `${rows.length} çuval`,
    `${t.totalRolls} top`,
    `${fmtM(t.totalQty)} m`,
    ...(t.totalKg > 0 ? [`${fmtM(t.totalKg)} kg`] : []),
    `Basım: ${dayjs(now).format('DD.MM.YYYY HH:mm:ss')}`,
  ].join(' · ');
  const body = rows
    .map(
      (r) => `<tr>
      <td><span class="box"></span></td>
      <td><span class="code">${escHtml(r.sackNo)}</span></td>
      <td>${escHtml(locText(r))}</td>
      <td>${contentCell(r, o)}</td>
      <td class="num">${r.rollCount}</td>
      <td class="num">${fmtM(r.totalQty)}</td>
      <td class="num">${r.weightKg != null ? fmtM(r.weightKg) : 'tartılmadı'}</td>
    </tr>`,
    )
    .join('');
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Çeki Listesi ${escHtml(print.manifestNo)}</title><style>${CSS}</style></head><body>
    <div class="head"><div class="title">ÇEKİ LİSTESİ (saha arama kağıdı)</div><div class="no">Çeki Listesi No: <b>${escHtml(print.manifestNo)}</b></div></div>
    <div class="meta">${escHtml(meta)}</div>
    <table><thead><tr><th>✓</th><th>Çuval Kodu</th><th>Yer</th><th>İçerik</th><th class="num">Top</th><th class="num">Metre</th><th class="num">Kg</th></tr></thead>
    <tbody>${body}</tbody>
    <tfoot><tr><td colspan="4">TOPLAM — ${rows.length} çuval</td><td class="num">${t.totalRolls}</td><td class="num">${fmtM(t.totalQty)}</td><td class="num">${t.totalKg > 0 ? fmtM(t.totalKg) : '—'}</td></tr></tfoot>
    </table></body></html>`;
}
