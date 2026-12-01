import { apiClient } from './api';
import type { ApiResponse } from '../types/api';

// =============================================================================
// Sevkiyat ÇALIŞMA KÂĞITLARI + irsaliye açıklaması — mobil client.
// Masaüstü emsali: `Electron/src/pages/Operations/SackContentEdit/service.ts`
// (`pickList` · `printPickList` · `contentDump`) ve `Shipments/service.ts`
// (`getDispatchNote` · `setDispatchNote`). Uçlar `Teks-Erp/src/routes/shipping.routes.ts`:
//   POST /sack-search/pick-list (524) · POST /sack-search/pick-list/print (552, clientToken)
//   POST /sack-search/content-dump (579) · GET|POST /shipments/:id/dispatch-note (774/775)
// Belge İÇERİĞİ (satır, sayı, CL numarası) sunucudan gelir; kâğıt masaüstü şablonunun
// ikiziyle çizilir (`pickListDoc.ts`, `sackDumpDoc.ts`).
// =============================================================================

export interface SackDocTag {
  id: string;
  code: string;
  name: string;
  hex: string;
  isActive: boolean;
}

export interface SackDocShipmentRef {
  id: string;
  shipmentNo: string;
  status: 'PLANNED' | 'DISPATCHED';
}

/** Çeki listesi satırı — çuval başına ürün·renk·en GRUPLU özet (masaüstü `PickListRow`). */
export interface PickListRow {
  id: string;
  sackNo: string;
  seq: number | null;
  weightKg: number | null;
  /** Çuval notu (TAM metin) — basılması opt-in. */
  notes: string | null;
  /** Etkin izler — basılması nottan AYRI opt-in. Eski backend göndermeyebilir. */
  tags?: SackDocTag[];
  customer?: { id: string; name: string } | null;
  branch?: { id: string; code: string | null; name: string } | null;
  shipment: SackDocShipmentRef | null;
  rollCount: number;
  swatchCount: number;
  totalQty: number;
  contents: { itemName: string; colorName: string | null; width: number | null; qty: number; rollCount: number }[];
}

/** Çeki listesi basım kaydı — CL numarası SUNUCUDA doğar; kâğıt `snapshot`tan çizilir. */
export interface PickListPrint {
  id: string;
  manifestNo: string;
  printedAt: string;
  snapshot: PickListRow[];
  reused: boolean;
}

type MusteriAdi = { itemName: string | null; colorName: string | null } | null;

/** İçerik dökümü — çuval başına TOP BAZLI satırlar (masaüstü `SackContentDumpSack`). */
export interface ContentDumpSack {
  id: string;
  sackNo: string;
  seq: number | null;
  weightKg: number | null;
  notes: string | null;
  customer: { id: string; name: string } | null;
  branch: { id: string; code: string | null; name: string } | null;
  shipment: SackDocShipmentRef | null;
  rollCount: number;
  totalQty: number;
  rolls: {
    id: string;
    barcode: string | null;
    itemName: string;
    colorName: string | null;
    width: number | null;
    qty: number;
    qualityGrade: string | null;
    musterideki?: MusteriAdi;
    etiket?: { itemName: string | null; colorName: string | null } | null;
    labelDirty?: boolean;
  }[];
  swatches: { id: string; barcode: string | null; itemName: string; colorName: string | null; musterideki?: MusteriAdi }[];
}

/** Döküm kapsamı: seçili çuvallar ya da partinin TAMAMI (id'leri SUNUCU çözer). */
export type ContentDumpScope = { sackIds: string[] } | { packingGroupId: string };

export const sackDocsService = {
  pickList: (sackIds: string[]): Promise<ApiResponse<PickListRow[]>> =>
    apiClient.post<ApiResponse<PickListRow[]>>('/shipping/sack-search/pick-list', { sackIds }).then((r) => r.data),

  /** Aynı içerik → aynı CL numarası (200, reused); yeni içerik → yeni CL (201). Token deneme başına tek. */
  printPickList: (sackIds: string[], clientToken: string): Promise<ApiResponse<PickListPrint>> =>
    apiClient
      .post<ApiResponse<PickListPrint>>('/shipping/sack-search/pick-list/print', { sackIds, clientToken })
      .then((r) => r.data),

  contentDump: (scope: ContentDumpScope): Promise<ApiResponse<ContentDumpSack[]>> =>
    apiClient.post<ApiResponse<ContentDumpSack[]>>('/shipping/sack-search/content-dump', scope).then((r) => r.data),

  getDispatchNote: (shipmentId: string): Promise<ApiResponse<{ dispatchNote: string | null }>> =>
    apiClient
      .get<ApiResponse<{ dispatchNote: string | null }>>(`/shipping/shipments/${shipmentId}/dispatch-note`)
      .then((r) => r.data),

  /** Sürüm doğurmaz; irsaliye basılırken canlı çözülür. `null` = temizle. */
  setDispatchNote: (shipmentId: string, dispatchNote: string | null): Promise<ApiResponse<unknown>> =>
    apiClient
      .post<ApiResponse<unknown>>(`/shipping/shipments/${shipmentId}/dispatch-note`, { dispatchNote })
      .then((r) => r.data),
};
