// Sevkiyatlar listesinin alt şeridi — filtreli KÜMENİN TAMAMI (sayfa toplamı değil).
// Backend `withSummary=true` ile listeyle AYNI where'den özet döner (Muhasebe Sevk
// ekranının bandıyla aynı uç ve sözleşme: metre + top BRÜT, iade düşülmez).
import apiClient from "@/services/apiClient";
import { buildCursorQueryString } from "@/lib/query-builder";
import type { CursorParams } from "@/types/api";
import type { TotalPart } from "@/components/data-table/ListTotals";
import type { ShipmentListItem } from "./types";

export interface ShipmentListSummary {
  shipmentCount: number;
  totalMeters: number;
  totalKg: number;
  /** Yeni backend (2.15.4 sonrası) gönderir; eski sunucuda yok → parça basılmaz. */
  rollCount?: number;
  sackCount?: number;
}

export interface ShipmentCursorResponse {
  success: boolean;
  data: ShipmentListItem[];
  summary?: ShipmentListSummary;
  pagination: { nextCursor: string | null; hasMore: boolean; limit: number; totalEstimate?: number };
}

/**
 * Liste isteği + özet. Özet YALNIZ ilk sayfada istenir: aynı filtrede her sonraki
 * sayfa aynı rakamı tekrar hesaplatırdı (sunucuda dört aggregate).
 */
export function listShipmentsWithSummary(params: CursorParams): Promise<ShipmentCursorResponse> {
  const qs = buildCursorQueryString(params);
  return apiClient
    .get<ShipmentCursorResponse>(`/api/shipping/shipments${qs}${params.cursor ? "" : "&withSummary=true"}`)
    .then((r) => r.data);
}

/** Alt şerit parçaları: N sevkiyat · N çuval · N top · X m · Y kg (kg yalnız tartı varsa). */
export function shipmentTotalsParts(s: ShipmentListSummary): TotalPart[] {
  return [
    { value: s.shipmentCount, unit: "sevkiyat" },
    { value: s.sackCount, unit: "çuval" },
    { value: s.rollCount, unit: "top" },
    { value: s.totalMeters, unit: "m" },
    { value: s.totalKg > 0 ? s.totalKg : null, unit: "kg", digits: 1 },
  ];
}
