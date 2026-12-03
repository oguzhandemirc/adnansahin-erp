import { useMemo, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { Factory } from "lucide-react";
import { Callout } from "@/components/ui/callout";
import { useShippingPreferWorkOrderOrder } from "@/hooks/usePricingEnabled";
import { sackHubService } from "./service";
import { openOrdersQuery } from "./openOrdersQuery";
import { otherCustomerProducedFor, useProducedForPreselect } from "./producedFor";
import type { ProducedForOrder } from "./types";

/**
 * Sevkiyat Kur'un iş emri siparişleri ("Bu çuvallar için üretildi") — sorgu + ön-seçim.
 *
 * Sipariş seçiminden BAĞIMSIZ, yalnız çuval kümesine bağlı ayrı sorgu: canlı önizleme her
 * seçimde yeniden yüklenir, alanı oradan okumak rozet/sırayı titretirdi. Eski backend alanı
 * göndermez → `undefined`, ekran bugünkü gibi. Bayrak açıkken ön-seçim bir kez uygulanır;
 * kapalıyken yok (gerekçe `producedFor.ts`).
 */
export function useProducedForOrders(args: {
  open: boolean;
  sackIds: string[];
  sackKey: string;
  customerId: string | undefined;
  branchId: string | null;
  /** Ön-seçim mevcut seçime EKLENİR (birleşim), silmez. */
  setOrderIds: Dispatch<SetStateAction<Set<string>>>;
}): ProducedForOrder[] | undefined {
  const { open, sackIds, sackKey, customerId, branchId, setOrderIds } = args;
  const preferWorkOrderOrder = useShippingPreferWorkOrderOrder();
  const q = useQuery({
    queryKey: ["shipment-produced-for", sackKey],
    queryFn: () => sackHubService.previewShipment({ sackIds }),
    enabled: open,
    staleTime: 30_000,
  });
  const list = q.data?.data?.producedForOrders;
  // Ön-seçim tablonun AYNI (aramasız) açık sipariş listesine bakar — görünmeyen sipariş seçilmez.
  const listQ = useQuery({
    ...openOrdersQuery(customerId ?? "", branchId, ""),
    enabled: open && preferWorkOrderOrder && !!customerId && !!list && list.length > 0,
  });
  const returnedIds = useMemo(
    () => (listQ.data ? new Set((listQ.data.data ?? []).map((o) => o.order.id)) : undefined),
    [listQ.data],
  );
  useProducedForPreselect({ enabled: preferWorkOrderOrder, open, list, sackKey, customerId, branchId, returnedIds, apply: (ids) => setOrderIds((prev) => new Set([...prev, ...ids])) });
  return list;
}

/** Toplar BAŞKA müşterinin siparişi için üretildiyse ayrı, belirgin uyarı — engel değil. */
export function OtherCustomerProducedFor({ list, customerId }: { list: ProducedForOrder[] | undefined; customerId: string | undefined }) {
  const other = otherCustomerProducedFor(list, customerId);
  if (other.length === 0) return null;
  return (
    <Callout tone="danger" icon={Factory} title="Toplar başka müşterinin siparişi için üretildi">
      <ul className="mt-1 space-y-0.5 text-xs">
        {other.map((p) => (
          <li key={p.orderId}>
            {p.rollCount} top · {Math.round(p.meters)} m → <span className="font-mono">{p.orderNumber}</span> ({p.customerName})
          </li>
        ))}
      </ul>
    </Callout>
  );
}
