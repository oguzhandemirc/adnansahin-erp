// =============================================================================
// "Bu top hangi sipariş için üretildi" — sevk anında TÜRETİLEN öneri (2026-12-03)
// =============================================================================
// Top ↔ sipariş satırı bağı YOKTUR (kök değişmez; karşılama `SackAllocation` ile
// sevk anında yazılır). Bu modül bağ KURMAZ, yalnız OKUR: topun iş emri(leri)
// (`workorder-rolls.helper` üç yolu) → iş emrinin AÇIK sipariş bağları
// (`WorkOrderToOrderLine`, `ACTIVE_ORDER_LINK`) → sipariş kimlikleri.
//
// İki okuyucu, tek kaynak:
//   • tahsis önceliği (`shipping.preferWorkOrderOrder`, `computeSackAllocations`
//     ve onarım önizlemesi) — `RollSpec.preferredOrderIds` buradan dolar;
//   • Sevkiyat Kur önizlemesinin `producedForOrders` alanı (rozet/uyarı/ön-seçim).
//
// Sorgu sayısı SABİT: çağıran topları zaten `ROLL_WORK_ORDER_SELECT` ile okur,
// burada yalnız tek `workOrderToOrderLine.findMany` (N+1 yok).
// =============================================================================
import type { Prisma } from "@prisma/client";
import { ACTIVE_ORDER_LINK } from "./order-link.helper";
import { workOrdersOfRoll, type RollWoLinks } from "./workorder-rolls.helper";

type Db = Pick<Prisma.TransactionClient, "workOrderToOrderLine">;

/** İş emri → bağlı olduğu siparişler (açık bağ; tekil, ilk bağlanan önce). */
export async function loadWorkOrderOrderIds(db: Db, workOrderIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const ids = [...new Set(workOrderIds)];
  if (ids.length === 0) return out;
  const links = await db.workOrderToOrderLine.findMany({
    where: { workOrderId: { in: ids }, ...ACTIVE_ORDER_LINK },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { workOrderId: true, orderLine: { select: { orderId: true } } },
  });
  for (const l of links) {
    const arr = out.get(l.workOrderId) ?? [];
    if (!arr.includes(l.orderLine.orderId)) arr.push(l.orderLine.orderId);
    out.set(l.workOrderId, arr);
  }
  return out;
}

/** Top → üretildiği siparişler (topun bütün iş emirlerinin birleşimi). Siparişsiz top haritada yer almaz. */
export async function loadRollProducedForOrders<R extends RollWoLinks & { id: string }>(
  db: Db,
  rolls: readonly R[],
): Promise<Map<string, string[]>> {
  const woByRoll = new Map<string, string[]>();
  for (const r of rolls) woByRoll.set(r.id, workOrdersOfRoll(r));
  const ordersByWo = await loadWorkOrderOrderIds(db, [...woByRoll.values()].flat());
  const out = new Map<string, string[]>();
  for (const [rollId, wos] of woByRoll) {
    const orderIds = [...new Set(wos.flatMap((w) => ordersByWo.get(w) ?? []))];
    if (orderIds.length > 0) out.set(rollId, orderIds);
  }
  return out;
}
