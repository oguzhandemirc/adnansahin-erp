// =============================================================================
// SEVK TAHSİSİ DÜZELTME — plan doğrulama · sipariş anlık görüntüsü · DTO (2026-12-03)
// =============================================================================
// Tek çağıran `shipment-allocation-correction.service.ts` (tx'i o açar, kilitleri o alır).
// =============================================================================
import { OrderStatus, Prisma } from "@prisma/client";
import { AppError } from "../../utils/app-error";
import type { MisallocationRawRow } from "./misallocation-candidates.helper";

export interface CorrectionMove {
  allocationId: string;
  toOrderLineId: string;
}

export interface PlannedMove {
  move: CorrectionMove;
  row: MisallocationRawRow;
}

export interface OrderSnap {
  orderNumber: string;
  shippedQty: number;
  status: OrderStatus;
  manualClosed: boolean;
}

export interface CorrectionShipmentDto {
  shipmentId: string;
  shipmentNo: string;
  addedOrderIds: string[];
  removedOrderIds: string[];
  /** Uygulamada irsaliyenin yeni sürümü; önizlemede NULL (belge donmaz). */
  documentVersion: number | null;
}

export interface CorrectionResultDto {
  moves: {
    allocationId: string;
    shipmentId: string;
    shipmentNo: string;
    sackNo: string | null;
    qty: number;
    from: { orderLineId: string; orderId: string; orderNumber: string };
    to: { orderLineId: string; orderId: string; orderNumber: string; quantity: number; shippedQtyAfter: number };
    /** Taşımadan sonra hedef kalemin sevki miktarını aşıyor (bilgi — engel DEĞİL). */
    exceedsLine: boolean;
  }[];
  orders: { orderId: string; orderNumber: string; before: OrderSnap; after: OrderSnap }[];
  shipments: CorrectionShipmentDto[];
}

/**
 * ② Kilit ALTINDA taze hüküm. Sıra: bayat (409) → zaten doğru (400) → aday dışı (400).
 * Tahsis etkin + DISPATCHED değilse ya da kilitlenen sevkiyat kümesinin dışına düşmüşse bayattır.
 */
export function validateCorrectionPlan(
  moves: CorrectionMove[],
  rows: MisallocationRawRow[],
  lockedShipmentIds: string[],
): PlannedMove[] {
  const byId = new Map(rows.map((r) => [r.allocId, r]));
  const locked = new Set(lockedShipmentIds);
  return moves.map((move) => {
    const row = byId.get(move.allocationId);
    if (!row || !locked.has(row.shipmentId)) {
      throw AppError.conflict("Tahsis artık etkin değil ya da sevkiyat geri alınmış — listeyi yenileyin", {
        code: "ALLOCATION_STALE", allocationId: move.allocationId,
      });
    }
    if (row.curIn === true) {
      throw AppError.badRequest(`${row.shipmentNo} / ${row.sackNo ?? "çuval"} tahsisi zaten doğru siparişte — taşınmaz`, {
        code: "ALLOCATION_ALREADY_CORRECT", allocationId: move.allocationId,
      });
    }
    if (!(row.candIds ?? []).includes(move.toOrderLineId)) {
      throw AppError.badRequest(
        "Seçilen sipariş kalemi bu malın asıl sahibi değil (topların iş emri o kaleme bağlı değil, müşteri/şube ya da kumaş-renk-en tutmuyor)",
        { code: "TARGET_NOT_CANDIDATE", allocationId: move.allocationId, toOrderLineId: move.toOrderLineId },
      );
    }
    return { move, row };
  });
}

export async function readOrderSnaps(tx: Prisma.TransactionClient, orderIds: string[]): Promise<Map<string, OrderSnap>> {
  const rows = await tx.order.findMany({
    where: { id: { in: orderIds } },
    select: { id: true, orderNumber: true, shippedQty: true, status: true, manualClosedById: true },
  });
  return new Map(
    rows.map((o) => [
      o.id,
      {
        orderNumber: o.orderNumber,
        shippedQty: Number(o.shippedQty),
        status: o.status,
        manualClosed: o.status === OrderStatus.COMPLETED && o.manualClosedById != null,
      },
    ]),
  );
}

export function correctionOrderDtos(p: {
  plan: PlannedMove[];
  orderOfLine: Map<string, string>;
  before: Map<string, OrderSnap>;
  after: Map<string, OrderSnap>;
  lineAfter: Map<string, { quantity: Prisma.Decimal; shippedQty: Prisma.Decimal }>;
  shipments: CorrectionShipmentDto[];
}): CorrectionResultDto {
  const moves = p.plan.map(({ move, row }) => {
    const toOrderId = p.orderOfLine.get(move.toOrderLineId)!;
    const line = p.lineAfter.get(move.toOrderLineId);
    const quantity = Number(line?.quantity ?? 0);
    const shippedQtyAfter = Number(line?.shippedQty ?? 0);
    return {
      allocationId: row.allocId,
      shipmentId: row.shipmentId,
      shipmentNo: row.shipmentNo,
      sackNo: row.sackNo,
      qty: Number(row.qty),
      from: { orderLineId: row.curLineId, orderId: row.curOrderId, orderNumber: row.curOrderNumber },
      to: {
        orderLineId: move.toOrderLineId, orderId: toOrderId,
        orderNumber: p.after.get(toOrderId)?.orderNumber ?? "", quantity, shippedQtyAfter,
      },
      exceedsLine: shippedQtyAfter > quantity,
    };
  });
  const orders = [...p.after.entries()]
    .map(([orderId, after]) => ({ orderId, orderNumber: after.orderNumber, before: p.before.get(orderId) ?? after, after }))
    .sort((a, b) => a.orderNumber.localeCompare(b.orderNumber));
  return { moves, orders, shipments: p.shipments };
}
