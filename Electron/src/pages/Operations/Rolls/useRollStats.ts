import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { parseUrlToQueryParams } from "@/lib/query-builder";
import { rollService, buildRollForceFilters, type RollStatusTabKey } from "./service";

/**
 * Envanter üst-satırındaki "Top/Metre" özeti için stats sorgusu. Liste tablosuyla
 * AYNI filtre tabanını (buildRollForceFilters + URL filtreleri + arama + tarih) ve
 * AYNI queryKey'i paylaşır → tek fetch + RefreshButton `["rolls"]` invalidate'i
 * ikisini birlikte tazeler. `tab=null` (KANBAN) iken sorgu kapalı.
 */
/** `ready=false` → kayıtlı süzgeç henüz URL'de değil, sorgu bekler. */
export function useRollStats(tab: RollStatusTabKey | null, ready = true) {
  const force = useMemo(() => (tab ? buildRollForceFilters(tab) : null), [tab]);
  return useScopedRollStats(force, tab, ready);
}

/**
 * `useRollStats`in genel biçimi: sekme kataloğu dışındaki bir top listesi (ör. Kartelalık
 * Stok, `KARTELA_MARKED_FILTERS`) kendi `forceFilters`ını verir. Kural aynı: listeyi
 * süren `useDataTable`a verilen `forceFilters` BİREBİR buraya da verilir → `/rolls/stats`
 * listeyle aynı where'i kurar. `force=null` → sorgu kapalı.
 */
export function useScopedRollStats(
  force: Record<string, string | string[]> | null,
  scopeKey: string | null,
  ready = true,
) {
  const [searchParams] = useSearchParams();
  const urlParams = useMemo(
    () => parseUrlToQueryParams(searchParams.toString(), { pageSize: 100 }),
    [searchParams],
  );
  const statsFilters = useMemo(
    () => ({ ...urlParams.filters, ...(force ?? {}) }),
    [urlParams.filters, force],
  );
  return useQuery({
    queryKey: [
      "rolls",
      scopeKey,
      "stats",
      statsFilters,
      urlParams.search,
      urlParams.dateField,
      urlParams.dateFrom,
      urlParams.dateTo,
    ],
    queryFn: () =>
      rollService.getStats({
        page: 1,
        pageSize: 1,
        sortBy: "createdAt",
        sortOrder: "desc",
        filters: statsFilters,
        search: urlParams.search,
        dateField: urlParams.dateField,
        dateFrom: urlParams.dateFrom,
        dateTo: urlParams.dateTo,
      }),
    enabled: force !== null && ready,
    staleTime: 0,
  });
}
