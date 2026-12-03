import type { ReasonPreset } from "@/pages/ReasonPresets/service";
import { apiErrorMessage } from "@/services/apiClient";
import { shipmentStatusLabels, type ShipmentStatus } from "@/pages/Operations/Shipments/types";
import { orderService, type OrderCancelPreviewWO } from "./service";
import type { Order } from "./types";
import { bulkCancelSummaryOf } from "@/lib/bulk-run";

// Sağ-tık hedefi, sıralı koşu ve `details.code` okuma İş Emirleri toplu
// iptaliyle ORTAK — tek kaynak `@/lib/bulk-run`; buradan yeniden ihraç edilir.
export { resolveMenuTargets, runSequential, apiErrorCode } from "@/lib/bulk-run";
export type { BulkRunResult as BulkCancelResult } from "@/lib/bulk-run";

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

/** "8 iptal edildi, 2 iptal edilemedi" — ön engelli olanlar da "edilemedi"ye sayılır. */
export function bulkCancelSummary(okCount: number, failCount: number): string {
  return bulkCancelSummaryOf("sipariş", okCount, failCount);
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
