import type { ReasonPreset } from "@/pages/ReasonPresets/service";
import { apiErrorMessage } from "@/services/apiClient";
import { shipmentStatusLabels, type ShipmentStatus } from "@/pages/Operations/Shipments/types";
import { orderService, type OrderCancelPreviewWO } from "./service";
import type { Order } from "./types";

/**
 * SAĞ-TIK HEDEFİ (masaüstü standardı, 2026-12-03 saha hatası: "hepsini seçip
 * sağ tık → iptal desek bile yalnız tıkladığım iptal oluyor").
 *
 * Sağ tıklanan satır SEÇİMİN İÇİNDEYSE eylem tüm seçime uygulanır; seçimin
 * DIŞINDAYSA yalnız o satıra. Sıra seçimdeki sıradır (listede görünen sıra).
 */
export function resolveMenuTargets<T extends { id: string }>(clicked: T, selected: readonly T[]): T[] {
  if (selected.length > 1 && selected.some((s) => s.id === clicked.id)) return [...selected];
  return [clicked];
}

/**
 * İptal sebebi gövdesi — tekil ve toplu iptalin TEK kaynağı.
 * Serbest metin yazıldıysa KOD GÖNDERİLMEZ: sunucu metinden türetemezse NULL
 * bırakır ve rapor onu "kodsuz" kovasında gösterir. Uydurulmuş bir kod,
 * raporun en çok güvendiği alanı sessizce kirletirdi.
 */
export function buildOrderCancelReason(
  chosen: ReasonPreset | undefined,
  freeText: string,
): { reasonCode?: string; reasonText: string } | undefined {
  if (!chosen) return undefined;
  if (chosen.requiresText) return { reasonText: freeText.trim() };
  return { reasonCode: chosen.code, reasonText: chosen.fullText ?? chosen.label };
}

/** Yerel durumdan bilinen engel (backend de aynı kuralla 409 verir). */
export function localCancelBlock(order: Pick<Order, "status">): string | null {
  if (order.status === "CANCELLED") return "Zaten iptal edilmiş";
  if (order.status === "COMPLETED") return "Tamamlanmış sipariş iptal edilemez";
  return null;
}

/** Hata kodu `details.code` altında yaşar (`body.code` hep undefined). */
export function apiErrorCode(e: unknown): string | null {
  const code = (e as { response?: { data?: { details?: { code?: unknown } } } } | undefined)?.response?.data
    ?.details?.code;
  return typeof code === "string" ? code : null;
}

export interface BulkCancelResult<T> {
  item: T;
  ok: boolean;
  /** Başarısızsa kullanıcıya gösterilen neden (sunucu mesajı). */
  error?: string;
  /** Başarısızsa `details.code` (varsa). */
  code?: string | null;
}

/**
 * Tekil iptal ucunu SIRAYLA (paralel DEĞİL) çağırır; bir hatada durmaz, her
 * sonucu toplar. Paralel çağrı aynı iş emrine bağlı siparişlerde kilit
 * çekişmesi (409 "tekrar deneyin") doğururdu.
 */
export async function runSequential<T>(
  items: readonly T[],
  fn: (item: T) => Promise<unknown>,
  onProgress?: (done: number) => void,
): Promise<BulkCancelResult<T>[]> {
  const results: BulkCancelResult<T>[] = [];
  for (const item of items) {
    try {
      await fn(item);
      results.push({ item, ok: true });
    } catch (e) {
      results.push({ item, ok: false, error: apiErrorMessage(e), code: apiErrorCode(e) });
    }
    onProgress?.(results.length);
  }
  return results;
}

/** "8 iptal edildi, 2 iptal edilemedi" — ön engelli olanlar da "edilemedi"ye sayılır. */
export function bulkCancelSummary(okCount: number, failCount: number): string {
  if (failCount === 0) return `${okCount} sipariş iptal edildi.`;
  if (okCount === 0) return `Hiçbir sipariş iptal edilmedi; ${failCount} iptal edilemedi.`;
  return `${okCount} iptal edildi, ${failCount} iptal edilemedi.`;
}

export interface Planned {
  order: Order;
  workOrders: OrderCancelPreviewWO[];
}
export interface Blocked {
  order: Order;
  reason: string;
}

/**
 * Önizleme SIRAYLA alınır (N paralel istek sunucuyu boğmasın); her sipariş ya
 * "iptal edilecek" ya da nedeniyle "iptal edilemeyecek" kovasına düşer.
 */
export async function loadPlan(orders: Order[]): Promise<{ planned: Planned[]; blocked: Blocked[] }> {
  const planned: Planned[] = [];
  const blocked: Blocked[] = [];
  for (const order of orders) {
    const local = localCancelBlock(order);
    if (local) {
      blocked.push({ order, reason: local });
      continue;
    }
    try {
      const res = await orderService.getCancelPreview(order.id, { quiet: true });
      const p = res.data;
      if (!p) {
        blocked.push({ order, reason: "Önizleme alınamadı" });
      } else if (p.canCancel === false) {
        // Ham enum YASAK — sözlük tek kaynak `Shipments/types.shipmentStatusLabels`.
        const list = p.activeShipments
          .map((s) => `${s.shipmentNo} (${shipmentStatusLabels[s.status as ShipmentStatus] ?? s.status})`)
          .join(", ");
        blocked.push({ order, reason: `Aktif sevkiyata bağlı: ${list}` });
      } else {
        planned.push({ order, workOrders: p.affectedWorkOrders });
      }
    } catch (e) {
      blocked.push({ order, reason: apiErrorMessage(e, "Önizleme alınamadı") });
    }
  }
  return { planned, blocked };
}
