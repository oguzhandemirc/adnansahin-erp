// =============================================================================
// YANLIŞ SİPARİŞE SAYILMIŞ SEVKLER — TEŞHİS LİSTESİ (salt okur, 2026-12-03)
// =============================================================================
// Uç: GET /api/shipping/repair/misallocated. Aday kümesinin TEK tanımı
// `helpers/misallocation-candidates.helper.ts`; burada yalnız sayfalama + kalem künyesi.
// Düzeltme (yazma) `shipment-allocation-correction.service.ts`te.
// =============================================================================
import { OrderStatus, Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import type { CursorPaginatedResponse } from "./base.service";
import { readShippingAllocWidthToleranceCm } from "./system-setting.service";
import {
  decodeMisallocationCursor,
  encodeMisallocationCursor,
  loadMisallocationRows,
  type MisallocationRawRow,
} from "./helpers/misallocation-candidates.helper";

export const MISALLOCATED_DEFAULT_LIMIT = 50;
export const MISALLOCATED_MAX_LIMIT = 200;

export interface MisallocationCandidateDto {
  orderLineId: string;
  orderId: string;
  orderNumber: string;
  quantity: number;
  shippedQty: number;
  orderStatus: OrderStatus;
  manualClosed: boolean;
}

export interface MisallocatedRowDto {
  allocationId: string;
  shipmentId: string;
  shipmentNo: string;
  /** Sevk zamanı (yoksa kayıt zamanı) — sıralama anahtarı. */
  dispatchedAt: string;
  customerId: string;
  customerName: string;
  sackId: string;
  sackNo: string | null;
  qty: number;
  itemName: string;
  colorName: string | null;
  width: number | null;
  current: { orderLineId: string; orderId: string; orderNumber: string };
  candidates: MisallocationCandidateDto[];
  /** Tek aday varsa o kalem; çok adayda NULL (`needsChoice`). */
  suggestedOrderLineId: string | null;
  needsChoice: boolean;
}

const CANDIDATE_SELECT = {
  id: true,
  orderId: true,
  quantity: true,
  shippedQty: true,
  order: { select: { orderNumber: true, status: true, manualClosedById: true } },
} satisfies Prisma.OrderLineSelect;

/** Aday kalemlerin künyesi — TEK sorgu (sayfadaki bütün satırlar için). */
export async function loadCandidateLines(
  db: Prisma.TransactionClient,
  lineIds: string[],
): Promise<Map<string, MisallocationCandidateDto>> {
  const ids = [...new Set(lineIds)];
  if (ids.length === 0) return new Map();
  const rows = await db.orderLine.findMany({ where: { id: { in: ids } }, select: CANDIDATE_SELECT });
  return new Map(
    rows.map((l) => [
      l.id,
      {
        orderLineId: l.id,
        orderId: l.orderId,
        orderNumber: l.order.orderNumber,
        quantity: Number(l.quantity),
        shippedQty: Number(l.shippedQty),
        orderStatus: l.order.status,
        manualClosed: l.order.status === OrderStatus.COMPLETED && l.order.manualClosedById != null,
      },
    ]),
  );
}

function toDto(r: MisallocationRawRow, lines: Map<string, MisallocationCandidateDto>): MisallocatedRowDto {
  const candIds = r.candIds ?? [];
  const candidates = candIds.map((id) => lines.get(id)).filter((c): c is MisallocationCandidateDto => c != null);
  return {
    allocationId: r.allocId,
    shipmentId: r.shipmentId,
    shipmentNo: r.shipmentNo,
    dispatchedAt: r.ts.toISOString(),
    customerId: r.customerId,
    customerName: r.customerName,
    sackId: r.sackId,
    sackNo: r.sackNo,
    qty: Number(r.qty),
    itemName: r.itemName,
    colorName: r.colorName,
    width: r.width == null ? null : Number(r.width),
    current: { orderLineId: r.curLineId, orderId: r.curOrderId, orderNumber: r.curOrderNumber },
    candidates,
    suggestedOrderLineId: candIds.length === 1 ? candIds[0]! : null,
    needsChoice: candIds.length > 1,
  };
}

/**
 * Yanlış siparişe sayılmış ETKİN sevk tahsisleri — en yeni sevk önce, cursor'lı.
 * Müşteri süzgeci ve sayfa SUNUCUDA; satır yalnız aday kümesi dolu ve şu anki kalem
 * dışarıdaysa döner.
 */
export async function listMisallocatedAllocations(input: {
  customerId?: string;
  cursor?: string;
  limit?: number;
}): Promise<CursorPaginatedResponse<MisallocatedRowDto>> {
  const limit = Math.min(Math.max(input.limit ?? MISALLOCATED_DEFAULT_LIMIT, 1), MISALLOCATED_MAX_LIMIT);
  const cursor = input.cursor ? decodeMisallocationCursor(input.cursor) : undefined;
  if (cursor === null) throw AppError.badRequest("Sayfa imleci geçersiz — listeyi baştan açın", { code: "INVALID_CURSOR" });

  const enTolerans = await readShippingAllocWidthToleranceCm();
  const raw = await loadMisallocationRows(
    prisma,
    { mode: "list", customerId: input.customerId, cursor, limit: limit + 1 },
    enTolerans,
  );
  const hasMore = raw.length > limit;
  const page = hasMore ? raw.slice(0, limit) : raw;
  const lines = await loadCandidateLines(prisma, page.flatMap((r) => r.candIds ?? []));
  const last = page[page.length - 1];
  return {
    success: true,
    data: page.map((r) => toDto(r, lines)),
    pagination: { nextCursor: hasMore && last ? encodeMisallocationCursor(last) : null, hasMore, limit },
  };
}
