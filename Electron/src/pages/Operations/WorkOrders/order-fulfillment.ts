import { isMeasuredUnit } from "@/lib/item-unit";
import type { WorkOrder } from "./types";

type OrderLink = NonNullable<WorkOrder["orderLinks"]>[number];

/**
 * Bir sipariş kaleminin açık (eksik sevk) metresi. Negatif clamp (aşım = 0).
 * Üretim hassasiyeti 1 ondalık ([[feedback_one_decimal_precision]]) — ham fark
 * döner; sıfır kararı için isEffectivelyZero kullan.
 */
export function lineOpen(quantity: number, shippedQty: number): number {
  return Math.max(0, quantity - shippedQty);
}

/**
 * Açık metraj, ÖLÇÜLEBİLİYORSA. KG/ADET satırın karşılaması metre defterinden
 * ölçülmez → `null` ("ölçülmüyor"); metreye DÜŞÜLMEZ. `unit` yoksa (eski backend)
 * metre sayılır — backend `isMeasuredLine` ikizi.
 */
export function lineOpenMeasured(line: {
  quantity: number | string;
  shippedQty?: number | string | null;
  unit?: string | null;
}): number | null {
  if (!isMeasuredUnit(line.unit)) return null;
  return lineOpen(Number(line.quantity), Number(line.shippedQty ?? 0));
}

/** 1 ondalığa yuvarlandığında sıfır mı (üretimde <0.05 m = 10cm altı ihmal). */
export function isEffectivelyZero(value: number): boolean {
  return value < 0.05;
}

export interface LinkedFulfillment {
  /** Yalnız metre birimli kalemlerin istenen toplamı. */
  requested: number;
  /** Yalnız metre birimli kalemlerin sevk toplamı (BRÜT, kalemin toplam sevki). */
  shipped: number;
  /** Ana sayı: metre birimli kalemlerin AÇIK toplamı — kalem başına `lineOpenMeasured` (aşım 0), sunucu `lineOpenQty` aynası. */
  open: number;
  /** Metre dışı (KG/ADET) kalem sayısı — üç sayıya girmez. */
  unmeasured: number;
}

/**
 * WO'ya bağlı sipariş kalemlerinin karşılanma özeti (rollup).
 * - İPTAL siparişlerin kalemleri HARİÇ (ölü talep aksiyon doğurmasın).
 * - Her orderLineId bir kez (distinct) — aynı kalem birden çok linkte sayılmaz.
 * - shippedQty kalemin TOPLAM sevkidir (spec havuzu); WO'ya atfedilmez.
 * - 2026-11-29: yalnız METRE birimli kalemler toplanır (KG metreye katılmaz); açık kalem başına hesaplanır.
 */
export function summarizeLinkedFulfillment(orderLinks: OrderLink[]): LinkedFulfillment {
  let requested = 0;
  let shipped = 0;
  let open = 0;
  let unmeasured = 0;
  const seen = new Set<string>();
  for (const link of orderLinks) {
    if (seen.has(link.orderLineId)) continue;
    seen.add(link.orderLineId);
    const ol = link.orderLine;
    if (!ol) continue;
    if (ol.order?.status === "CANCELLED") continue;
    const lineOpenM = lineOpenMeasured(ol);
    if (lineOpenM === null) {
      unmeasured++;
      continue;
    }
    requested += Number(ol.quantity ?? 0);
    shipped += Number(ol.shippedQty ?? 0);
    open += lineOpenM;
  }
  return { requested, shipped, open, unmeasured };
}
