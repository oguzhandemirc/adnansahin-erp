import { sackHubService } from "./service";

/**
 * Sevkiyat Kur açık sipariş sorgusu — TEK tanım. Tablo (`ShipmentOrderSelect`) ve
 * iş emri siparişi ön-seçimi (`useProducedForOrders`) aynı anahtarı paylaşır: ön-seçim
 * yalnız tabloda dönen siparişlere uygulanır, iki ayrı anahtar iki ayrı liste demektir.
 *
 * ⚠️ `search` ANAHTARA girer — girmezse iki farklı terimin sonucu aynı cache satırını
 * paylaşır ve liste "bazen aramalı, bazen değil" olur.
 */
export function openOrdersQuery(customerId: string, branchId: string | null, search: string) {
  return {
    queryKey: ["packing", "open-orders", customerId, branchId ?? null, search] as const,
    queryFn: () =>
      sackHubService.listOpenOrders({
        customerId,
        branchId: branchId ?? undefined,
        search: search || undefined,
      }),
    staleTime: 15_000,
  };
}
