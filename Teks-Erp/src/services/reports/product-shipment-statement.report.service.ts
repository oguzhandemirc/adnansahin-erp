// =============================================================================
// ÜRÜN SEVK EKSTRESİ — "Bu kumaştan (desen, renk, en) kime ne kadar mal gönderdik?"
// =============================================================================
// Müşteri Karnesi müşteri merkezlidir; bu rapor KUMAŞ merkezlidir: seçilen kumaş / renk /
// en için dönemde kime, hangi belgeyle, kaç top ve kaç metre gittiğini döker.
//
// ── TEK TANIM ─────────────────────────────────────────────────────────────
// Metraj YALNIZ `_shipped.ts`ten okunur (`collectShippedLines`): brüt = canlı sevk +
// `RollReturn` geri-eklemesi + doğrudan sevk. Σ satır metresi = Müşteri Karnesi'nin sevk
// toplamı (aynı parça kümesi; bekçi kilitler).
//
// ── BRÜT, İADE AYRI ───────────────────────────────────────────────────────
// İade metresi brütten DÜŞÜLMEZ, ayrı alandır (`returnedQty`). Çapa SEVKİYATTIR: dönemde
// çıkan belgenin bugüne kadar iade edilen kısmı (iade karnesi ise iadenin tarihine bakar —
// iki rakam aynı soruyu cevaplamaz). Storno iade değildir: stornolu sevkiyat DISPATCHED
// olmadığı için hiç girmez.
//
// ── SÜZGEÇ ────────────────────────────────────────────────────────────────
// Satırlar süzgeçsiz BİR KEZ toplanır, süzme JS'te: seçici kaynağı (`secenekler`) zaten
// süzgeçsiz kümeyi ister, ikinci sorgu gereksizdir (`_secenekler` notu). Kumaş/renk/en
// süzgeci kumaşı bilinmeyen satırı (doğrudan sevk mutabakat farkı) DIŞARIDA bırakır —
// Müşteri Karnesi'nin `cellMatches` davranışıyla aynı. En karşılaştırması normalize
// ondalık metinle (`normalizeWidth`), float yok. Eni boş top yalnız süzgeçsizde görünür.
//
// ── SATIR TAVANI ──────────────────────────────────────────────────────────
// Özet ve müşteri kırılımı TÜM süzülmüş kümeden; satır dökümü `MAX_ROWS`ta kırpılır ve
// kırpılan sayı `rowsOmitted` ile SÖYLENİR (open-order-coverage `linesOmitted` emsali).
// =============================================================================

import { Prisma } from "@prisma/client";
import type { DateRange } from "./_shared";
import { collectShippedLines, type ShippedLine } from "./_shipped";
import { hasAny, normalizeWidth } from "./_filters";
import { droppedRows, hasFilters, optionList, SECENEK_MAX, type SebepSecenek, type WithSecenekler } from "./_secenekler";

/** Tek yanıtta basılan en çok satır — aşılırsa kırpılır ve `rowsOmitted` söyler. */
export const PRODUCT_SHIPMENT_MAX_ROWS = 2000;

export interface ProductShipmentStatementFilter {
  customerId?: string[];
  itemId?: string[];
  colorId?: string[];
  /** Normalize en listesi (`normalizeWidth` biçimi). */
  width?: string[];
}

export interface ProductShipmentStatementSummary {
  /** Brüt top (iade edilenler dahil). */
  rollCount: number;
  /** Brüt metre (iade düşülmez). */
  qty: number;
  returnedRollCount: number;
  /** Dönemde çıkan belgelerden bugüne kadar iade edilen metre (iptal edilmemiş `RollReturn`). */
  returnedQty: number;
  /** Ayrı belge (sevkiyat + doğrudan sevk) sayısı. */
  shipmentCount: number;
  customerCount: number;
  /** Süzülmüş satır sayısı (kırpmadan önce). */
  rowCount: number;
}

export interface ProductShipmentCustomerRow {
  customerId: string;
  customerName: string;
  customerCode: string | null;
  rollCount: number;
  qty: number;
  returnedRollCount: number;
  returnedQty: number;
  shipmentCount: number;
}

export interface ProductShipmentStatementRow {
  /** Sevk anı (ISO) — `dispatchedAt` / doğrudan sevkte `shippedAt`. */
  date: string;
  sourceKind: "SHIPMENT" | "DIRECT";
  sourceId: string;
  /** Belge no (doğuşta materyalize `shipmentNo`; irsaliye no ile aynı). */
  docNo: string;
  customerId: string;
  customerName: string;
  customerCode: string | null;
  /** `null` = kumaşı bilinmeyen (doğrudan sevk mutabakat farkı). */
  itemId: string | null;
  itemCode: string | null;
  itemName: string | null;
  colorId: string | null;
  colorCode: string | null;
  colorName: string | null;
  /** En (cm), normalize ondalık metin ("180", "152.5"); `null` = en kaydı yok. */
  width: string | null;
  rollCount: number;
  qty: number;
  returnedRollCount: number;
  returnedQty: number;
}

export interface ProductShipmentStatement extends WithSecenekler {
  summary: ProductShipmentStatementSummary;
  /** Metreye göre azalan. */
  byCustomer: ProductShipmentCustomerRow[];
  /** Tarihe göre artan; en çok `PRODUCT_SHIPMENT_MAX_ROWS` — tavanda EN YENİ satırlar kalır, eskiler `rowsOmitted`. */
  rows: ProductShipmentStatementRow[];
  /** Tavan yüzünden basılmayan satır sayısı (0 = tam liste). */
  rowsOmitted: number;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const tr = (a: string | null, b: string | null): number => (a ?? "").localeCompare(b ?? "", "tr");
const inList = (list: string[] | undefined, v: string | null): boolean => !hasAny(list) || (v != null && list.includes(v));

function toRow(l: ShippedLine): ProductShipmentStatementRow {
  return {
    date: l.at.toISOString(),
    sourceKind: l.sourceKind,
    sourceId: l.sourceId,
    docNo: l.docNo,
    customerId: l.customerId,
    customerName: l.customerName,
    customerCode: l.customerCode,
    itemId: l.itemId,
    itemCode: l.itemCode,
    itemName: l.itemName,
    colorId: l.colorId,
    colorCode: l.colorCode,
    colorName: l.colorName,
    width: l.width == null ? null : normalizeWidth(l.width),
    rollCount: l.rollCount,
    qty: round3(l.qty),
    returnedRollCount: l.returnedRollCount,
    returnedQty: round3(l.returnedQty),
  };
}

const matches = (f: ProductShipmentStatementFilter, r: ProductShipmentStatementRow): boolean =>
  inList(f.customerId, r.customerId) && inList(f.itemId, r.itemId) && inList(f.colorId, r.colorId) && inList(f.width, r.width);

function summarize(rows: ProductShipmentStatementRow[]): { summary: ProductShipmentStatementSummary; byCustomer: ProductShipmentCustomerRow[] } {
  const byCust = new Map<string, ProductShipmentCustomerRow & { docs: Set<string> }>();
  const docs = new Set<string>();
  for (const r of rows) {
    docs.add(r.sourceId);
    let c = byCust.get(r.customerId);
    if (!c) {
      c = { customerId: r.customerId, customerName: r.customerName, customerCode: r.customerCode, rollCount: 0, qty: 0, returnedRollCount: 0, returnedQty: 0, shipmentCount: 0, docs: new Set() };
      byCust.set(r.customerId, c);
    }
    c.rollCount += r.rollCount;
    c.qty += r.qty;
    c.returnedRollCount += r.returnedRollCount;
    c.returnedQty += r.returnedQty;
    c.docs.add(r.sourceId);
  }
  const byCustomer = [...byCust.values()]
    .map(({ docs: d, ...c }) => ({ ...c, qty: round3(c.qty), returnedQty: round3(c.returnedQty), shipmentCount: d.size }))
    .sort((a, b) => b.qty - a.qty || tr(a.customerName, b.customerName) || a.customerId.localeCompare(b.customerId));
  const sum = (k: "rollCount" | "qty" | "returnedRollCount" | "returnedQty") => rows.reduce((s, r) => s + r[k], 0);
  return {
    summary: {
      rollCount: sum("rollCount"),
      qty: round3(sum("qty")),
      returnedRollCount: sum("returnedRollCount"),
      returnedQty: round3(sum("returnedQty")),
      shipmentCount: docs.size,
      customerCount: byCustomer.length,
      rowCount: rows.length,
    },
    byCustomer,
  };
}

/** En seçici kaynağı: normalize kod, sayısal sıralı (Decimal karşılaştırması — metin sıralaması "90" > "180" derdi). */
function widthOptions(rows: ProductShipmentStatementRow[]): SebepSecenek[] {
  const codes = [...new Set(rows.map((r) => r.width).filter((w): w is string => w != null))];
  return codes
    .sort((a, b) => new Prisma.Decimal(a).comparedTo(b))
    .slice(0, SECENEK_MAX)
    .map((code) => ({ code, ad: `${code} cm` }));
}

/** Satır sırası: tarih ↑, belge no, kumaş, renk, en — deterministik. */
const rowOrder = (a: ProductShipmentStatementRow, b: ProductShipmentStatementRow): number =>
  a.date.localeCompare(b.date) || tr(a.docNo, b.docNo) || tr(a.itemName, b.itemName) || tr(a.colorName, b.colorName) || tr(a.width, b.width);

/**
 * Satır tavanı: tarih ↑ sıralı diziden EN YENİ `max` satır (sondan kes) — görüntü sırası artan kalır.
 * Baştan kesmek bugünü gizler; ekstreye bakan çoğu zaman son sevki arar.
 */
export function capNewest<T>(sortedAsc: T[], max: number): { rows: T[]; rowsOmitted: number } {
  const rowsOmitted = Math.max(0, sortedAsc.length - max);
  return { rows: sortedAsc.slice(rowsOmitted), rowsOmitted };
}

/** UUID'ler PG'den küçük harfle döner; elle yazılmış/kopyalanmış BÜYÜK harfli id süzgeçte sessizce "yok" sayılmasın. */
const lowerIds = (ids: string[] | undefined): string[] | undefined => ids?.map((id) => id.toLowerCase());

function normalizeFilter(f: ProductShipmentStatementFilter): ProductShipmentStatementFilter {
  return { ...f, customerId: lowerIds(f.customerId), itemId: lowerIds(f.itemId), colorId: lowerIds(f.colorId) };
}

export async function getProductShipmentStatement(range: DateRange, filter: ProductShipmentStatementFilter = {}): Promise<ProductShipmentStatement> {
  const f = normalizeFilter(filter);
  const all = (await collectShippedLines(range)).map(toRow);
  const filtered = hasFilters(f) ? all.filter((r) => matches(f, r)) : all;
  filtered.sort(rowOrder);
  const { summary, byCustomer } = summarize(filtered);
  return {
    summary,
    byCustomer,
    ...capNewest(filtered, PRODUCT_SHIPMENT_MAX_ROWS),
    secenekler: {
      customerId: optionList(all.map((r) => ({ id: r.customerId, ad: r.customerName, kod: r.customerCode }))),
      itemId: optionList(all.map((r) => ({ id: r.itemId, ad: r.itemName, kod: r.itemCode }))),
      colorId: optionList(all.map((r) => ({ id: r.colorId, ad: r.colorName, kod: r.colorCode }))),
      width: widthOptions(all),
    },
    dusenSatir: droppedRows(hasFilters(f) ? all.length : null, filtered.length),
  };
}
