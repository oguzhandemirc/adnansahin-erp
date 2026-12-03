import apiClient from "@/services/apiClient";
import type { ApiResponse, CursorPaginatedResponse } from "@/types/api";
import type { OrderStatus } from "@/types/enums";

/**
 * YANLIŞ SİPARİŞE SAYILAN SEVKLER — sunucu sözleşmesi (Teks-Erp commit 511328f7,
 * `routes/shipping.routes.ts` /repair/misallocated*). Alanlar sunucudakiyle BİREBİR;
 * istek gövdesi elle kurulur → yeni alan iki uçta birlikte eklenir (sessiz allowlist).
 */
export interface MisallocationCandidate {
  orderLineId: string;
  orderId: string;
  orderNumber: string;
  quantity: number;
  shippedQty: number;
  orderStatus: OrderStatus;
  /** COMPLETED + elle kapatılmış. */
  manualClosed: boolean;
}

export interface MisallocatedRow {
  /** Taşınacak tahsis — `move.allocationId`. */
  allocationId: string;
  shipmentId: string;
  shipmentNo: string;
  dispatchedAt: string;
  customerId: string;
  customerName: string;
  sackId: string;
  sackNo: string | null;
  /** Metre — BÜTÜN tahsis taşınır. */
  qty: number;
  itemName: string;
  colorName: string | null;
  width: number | null;
  /** Şu an yazıldığı (yanlış) kalem. */
  current: { orderLineId: string; orderId: string; orderNumber: string };
  /** Asıl sahip adayları (en az 1). */
  candidates: MisallocationCandidate[];
  /** Tek adayda dolu. */
  suggestedOrderLineId: string | null;
  /** Çok aday → kullanıcı modalda seçer. */
  needsChoice: boolean;
}

export interface MisallocationMove {
  allocationId: string;
  toOrderLineId: string;
}

interface OrderSnapshot {
  orderNumber: string;
  shippedQty: number;
  status: OrderStatus;
  manualClosed: boolean;
}

export interface CorrectionResult {
  moves: {
    allocationId: string;
    shipmentId: string;
    shipmentNo: string;
    sackNo: string | null;
    qty: number;
    from: { orderLineId: string; orderId: string; orderNumber: string };
    to: {
      orderLineId: string;
      orderId: string;
      orderNumber: string;
      quantity: number;
      shippedQtyAfter: number;
    };
    /** Taşımadan sonra hedef kalem sevki > miktar (bilgi, ENGEL DEĞİL). */
    exceedsLine: boolean;
  }[];
  orders: { orderId: string; orderNumber: string; before: OrderSnapshot; after: OrderSnapshot }[];
  shipments: {
    shipmentId: string;
    shipmentNo: string;
    addedOrderIds: string[];
    removedOrderIds: string[];
    documentVersion: number | null;
  }[];
}

export interface MisallocatedListParams {
  customerId?: string | null;
  cursor?: string | null;
  limit?: number;
}

const BASE = "/api/shipping/repair/misallocated";

export const misallocatedService = {
  /** Liste — sunucu YAZMAZ; süzme ve sayfalama sunucuda. */
  list: ({
    customerId,
    cursor,
    limit = 50,
  }: MisallocatedListParams): Promise<CursorPaginatedResponse<MisallocatedRow>> =>
    apiClient
      .get<CursorPaginatedResponse<MisallocatedRow>>(BASE, {
        params: { limit, ...(customerId ? { customerId } : {}), ...(cursor ? { cursor } : {}) },
      })
      .then((r) => r.data),

  /** Önizleme — aynı motor tx içinde koşar ve geri sarılır; yazma YOK. */
  preview: (moves: MisallocationMove[]): Promise<ApiResponse<CorrectionResult>> =>
    apiClient.post<ApiResponse<CorrectionResult>>(`${BASE}/preview`, { moves }).then((r) => r.data),

  /** Uygula — `clientToken` mantıksal deneme başına bir kez; aynı token + aynı liste = tek işlem. */
  apply: (body: {
    moves: MisallocationMove[];
    reason: string;
    clientToken: string;
  }): Promise<ApiResponse<CorrectionResult>> =>
    apiClient.post<ApiResponse<CorrectionResult>>(`${BASE}/apply`, body).then((r) => r.data),
};
