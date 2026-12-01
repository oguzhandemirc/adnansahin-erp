// =============================================================================
// Çuval İÇERİK DÖKÜMÜ — TEK MODEL (saf; `sackDumpDoc.test.ts`).
// Masaüstü `Electron/src/pages/Operations/SackContentEdit/sackDump/types.ts` (`fromDumpRows`)
// + `dumpModel.ts` (`buildSackDumpModel`) ikizi: kolon, başlık, boş hücre ve alt toplam
// metni AYNI. Satırlar `POST /sack-search/content-dump`tan gelir ("top çuvalda mı" kararı
// sunucuda — `SACK_ABSENT_STATUSES` istemciye kopyalanmaz); toplamlar masaüstüyle aynı
// kuralla bu satırlardan toplanır. Masaüstündeki Excel çıktısı mobilde yok (yazdır/PDF).
// =============================================================================
import dayjs from 'dayjs';
import type { ContentDumpSack } from '../../../services/sackDocs.service';

/** Kumaş+renk adı rejimi — `shipping.sackDumpNameMode` varsayılanı, döküm penceresi tek seferlik ezer. */
export type SackDumpNameMode = 'ikisi' | 'bizdeki' | 'musterideki';

export const SACK_DUMP_NAME_MODE_OPTIONS: readonly { value: SackDumpNameMode; label: string }[] = [
  { value: 'ikisi', label: 'İkisi (varsayılan)' },
  { value: 'bizdeki', label: 'Bizdeki ad' },
  { value: 'musterideki', label: 'Müşterideki ad' },
];

export interface SackDumpRoll {
  barcode: string | null;
  itemName: string;
  colorName: string | null;
  width: number | null;
  qty: number;
  qualityGrade: string | null;
  musteriItemName?: string | null;
  musteriColorName?: string | null;
  etiketAd?: string | null;
  etiketBasildi?: boolean;
  etiketBayat?: boolean;
}

export interface SackDump {
  sackNo: string;
  customerName: string | null;
  branchName: string | null;
  branchCode: string | null;
  weightKg: number | null;
  notes: string | null;
  shipmentNo: string | null;
  rolls: SackDumpRoll[];
  swatches: { barcode: string | null; itemName: string; colorName: string | null; musteriItemName?: string | null; musteriColorName?: string | null }[];
}

export interface SackDumpOptions {
  withNotes?: boolean;
  nameMode?: SackDumpNameMode;
  /** Kapsam etiketi (parti dökümü): kâğıt hangi seçime ait olduğunu YAZAR ve kendini tarihler. */
  scopeLabel?: string;
}

export const dumpTotalQty = (d: SackDump): number => d.rolls.reduce((a, r) => a + r.qty, 0);
export const dumpRowCount = (dumps: readonly SackDump[]): number => dumps.reduce((a, d) => a + d.rolls.length + d.swatches.length, 0);
export const dumpHasNotes = (dumps: readonly SackDump[]): boolean => dumps.some((d) => !!d.notes);

/** Masaüstü yazdır/PDF tavanı (`actions.ts` PDF_MAX_ROWS) — üstünde belge üretilmez. */
export const DUMP_PRINT_MAX_ROWS = 10000;
export function dumpTooLargeText(rows: number): string | null {
  return rows > DUMP_PRINT_MAX_ROWS ? `Döküm çok büyük (${rows.toLocaleString('tr-TR')} satır) — daha az çuval seçin.` : null;
}

/** `content-dump` yanıtı → normalize döküm (masaüstü `fromDumpRows` ile aynı eşleme). */
export function fromDumpRows(rows: readonly ContentDumpSack[]): SackDump[] {
  return rows.map((s) => ({
    sackNo: s.sackNo,
    customerName: s.customer?.name ?? null,
    branchName: s.branch?.name ?? null,
    branchCode: s.branch?.code ?? null,
    weightKg: s.weightKg,
    notes: s.notes,
    shipmentNo: s.shipment?.shipmentNo ?? null,
    rolls: s.rolls.map((r) => ({
      barcode: r.barcode,
      itemName: r.itemName,
      colorName: r.colorName,
      width: r.width,
      qty: r.qty,
      qualityGrade: r.qualityGrade || null,
      musteriItemName: r.musterideki?.itemName ?? null,
      musteriColorName: r.musterideki?.colorName ?? null,
      etiketAd: r.etiket ? [r.etiket.itemName, r.etiket.colorName].filter(Boolean).join(' · ') || null : null,
      etiketBasildi: !!r.etiket,
      etiketBayat: !!r.labelDirty,
    })),
    swatches: s.swatches.map((w) => ({
      barcode: w.barcode,
      itemName: w.itemName,
      colorName: w.colorName,
      musteriItemName: w.musterideki?.itemName ?? null,
      musteriColorName: w.musterideki?.colorName ?? null,
    })),
  }));
}

// ── Model ─────────────────────────────────────────────────────────────────────

export type DumpKind = 'text' | 'qty' | 'int' | 'cm';
export type DumpCell = string | number | null;
export interface DumpColumn { key: string; label: string; kind: DumpKind }
export interface DumpTable { columns: DumpColumn[]; rows: DumpCell[][]; foot: DumpCell[] | null }
export interface DumpSackSection {
  sackNo: string;
  meta: [string, string][];
  note: string | null;
  rolls: DumpTable | null;
  swatches: DumpTable | null;
}
export interface DumpModel { title: string; docMeta: string; summary: DumpTable | null; sacks: DumpSackSection[] }

export const EMPTY_SACK_TEXT = 'Çuval boş — top yok.';
const DASH = '—';
const CUSTOMERLESS = 'Müşterisiz (genel stok)';
const q3 = (n: number): number => Math.round(n * 1000) / 1000;
const upTo3Text = (n: number): string => n.toLocaleString('tr-TR', { maximumFractionDigits: 3 });

export function dumpCellText(kind: DumpKind, v: DumpCell): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (kind === 'int') return String(v);
  const s = upTo3Text(v);
  return kind === 'cm' ? `${s} cm` : s;
}

const orDash = (s: string | null | undefined): string => (s && s.trim() ? s : DASH);
const txt = (key: string, label: string): DumpColumn => ({ key, label, kind: 'text' });

function nameColumns(mode: SackDumpNameMode): DumpColumn[] {
  return [
    ...(mode === 'musterideki' ? [] : [txt('item', 'Kumaş'), txt('color', 'Renk')]),
    ...(mode === 'bizdeki' ? [] : [txt('musteriItem', 'Müşteri kumaş'), txt('musteriColor', 'Müşteri renk')]),
  ];
}

/** Müşteri karşılığı YOKSA hücre boş — bizim adımız müşterinin adıymış gibi basılmaz. */
function nameCells(mode: SackDumpNameMode, x: { itemName: string; colorName: string | null; musteriItemName?: string | null; musteriColorName?: string | null }): DumpCell[] {
  return [
    ...(mode === 'musterideki' ? [] : [orDash(x.itemName), x.colorName ?? 'Ham']),
    ...(mode === 'bizdeki' ? [] : [x.musteriItemName ?? '', x.musteriColorName ?? '']),
  ];
}

function etiketText(r: SackDumpRoll): string {
  if (!r.etiketBasildi) return 'basılmamış';
  return `${r.etiketBayat ? 'BAYAT — ' : ''}${r.etiketAd ?? '(ad kayıtlı değil)'}`;
}

function rollTable(d: SackDump, mode: SackDumpNameMode): DumpTable | null {
  if (d.rolls.length === 0) return null;
  const columns: DumpColumn[] = [
    txt('barcode', 'Barkod'),
    ...nameColumns(mode),
    txt('etiket', 'Etikette'),
    { key: 'width', label: 'En', kind: 'cm' },
    { key: 'qty', label: 'Metre', kind: 'qty' },
    txt('quality', 'Kalite'),
  ];
  const rows = d.rolls.map((r): DumpCell[] => [r.barcode ?? 'Açık Kumaş', ...nameCells(mode, r), etiketText(r), r.width ?? DASH, q3(r.qty), orDash(r.qualityGrade)]);
  const foot = columns.map((c, i): DumpCell => (i === 0 ? `TOPLAM (${d.rolls.length} top)` : c.key === 'qty' ? q3(dumpTotalQty(d)) : null));
  return { columns, rows, foot };
}

function swatchTable(d: SackDump, mode: SackDumpNameMode): DumpTable | null {
  if (d.swatches.length === 0) return null;
  return {
    columns: [txt('barcode', 'Barkod'), ...nameColumns(mode)],
    rows: d.swatches.map((s): DumpCell[] => [s.barcode ?? 'Kartela', ...nameCells(mode, s)]),
    foot: null,
  };
}

function sackMeta(d: SackDump): [string, string][] {
  const opt = (cond: unknown, l: string, v: string): [string, string][] => (cond ? [[l, v]] : []);
  return [
    ['Müşteri', d.customerName ?? CUSTOMERLESS],
    ...opt(d.branchName, 'Şube', d.branchName ?? ''),
    ...opt(d.branchCode, 'İhracat Kodu', d.branchCode ?? ''),
    ['Top', String(d.rolls.length)],
    ['Metre', dumpCellText('qty', q3(dumpTotalQty(d)))],
    // Tartılmamış çuvalda 0 yazılmaz — "0 kg" ile "tartılmadı" farklı bilgi.
    ['Kg', d.weightKg != null ? dumpCellText('qty', d.weightKg) : 'tartılmadı'],
    ...opt(d.swatches.length > 0, 'Kartela', String(d.swatches.length)),
    ...opt(d.shipmentNo, 'Sevkiyat', d.shipmentNo ?? ''),
  ];
}

const SUMMARY_COLUMNS: DumpColumn[] = [
  txt('sackNo', 'Çuval No'),
  txt('customer', 'Müşteri'),
  txt('branch', 'Şube'),
  txt('branchCode', 'İhracat Kodu'),
  { key: 'rollCount', label: 'Top', kind: 'int' },
  { key: 'qty', label: 'Metre', kind: 'qty' },
  { key: 'weightKg', label: 'Kg', kind: 'qty' },
  { key: 'swatchCount', label: 'Kartela', kind: 'int' },
  txt('shipmentNo', 'Sevkiyat'),
];

function summaryTable(dumps: readonly SackDump[]): DumpTable {
  const rows = dumps.map((d): DumpCell[] => [
    d.sackNo,
    d.customerName ?? CUSTOMERLESS,
    orDash(d.branchName),
    orDash(d.branchCode),
    d.rolls.length,
    q3(dumpTotalQty(d)),
    d.weightKg ?? 'tartılmadı',
    d.swatches.length,
    orDash(d.shipmentNo),
  ]);
  const weighed = dumps.filter((d) => d.weightKg != null);
  const foot: DumpCell[] = [
    `TOPLAM (${dumps.length} çuval)`,
    null,
    null,
    null,
    dumps.reduce((a, d) => a + d.rolls.length, 0),
    q3(dumps.reduce((a, d) => a + dumpTotalQty(d), 0)),
    weighed.length > 0 ? q3(weighed.reduce((a, d) => a + (d.weightKg ?? 0), 0)) : 'tartılmadı',
    dumps.reduce((a, d) => a + d.swatches.length, 0),
    null,
  ];
  return { columns: SUMMARY_COLUMNS, rows, foot };
}

function dumpTitle(dumps: readonly SackDump[], scopeLabel: string | undefined): string {
  const customers = [...new Set(dumps.map((d) => d.customerName).filter((v): v is string => !!v))];
  const scope = scopeLabel && customers.length === 1 ? `${customers[0]} — ${scopeLabel}` : scopeLabel;
  if (scope) return `ÇUVAL İÇERİK DÖKÜMÜ — ${scope}`;
  return dumps.length === 1 ? `ÇUVAL İÇERİK DÖKÜMÜ — ${dumps[0]!.sackNo}` : `ÇUVAL İÇERİK DÖKÜMÜ — ${dumps.length} çuval`;
}

/** Döküm → tek model. `now` yalnız testte verilir (basım damgası deterministik olsun). */
export function buildSackDumpModel(dumps: readonly SackDump[], opts: SackDumpOptions = {}, now: Date = new Date()): DumpModel {
  const mode: SackDumpNameMode = opts.nameMode ?? 'ikisi';
  const totalRolls = dumps.reduce((a, d) => a + d.rolls.length, 0);
  const totalQty = q3(dumps.reduce((a, d) => a + dumpTotalQty(d), 0));
  const docMeta = [
    `${dumps.length} çuval`,
    `${totalRolls} top`,
    `${dumpCellText('qty', totalQty)} m`,
    `Basım: ${dayjs(now).format('DD.MM.YYYY HH:mm:ss')}`,
    ...(opts.withNotes ? ['çuval notları dahil'] : []),
  ].join(' · ');
  return {
    title: dumpTitle(dumps, opts.scopeLabel),
    docMeta,
    summary: dumps.length > 1 ? summaryTable(dumps) : null,
    sacks: dumps.map((d) => ({
      sackNo: d.sackNo,
      meta: sackMeta(d),
      note: opts.withNotes && d.notes ? d.notes : null,
      rolls: rollTable(d, mode),
      swatches: swatchTable(d, mode),
    })),
  };
}
