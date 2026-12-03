import { useEffect } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";

// =============================================================================
// LİSTEDEN AYRILINCA ÖNBELLEK İLK SAYFAYA İNER (2026-12-03)
// =============================================================================
// Menü varsayılan olarak AYNI sekmede açınca (`use-tab-target.ts`, tercih `tabs.openMode`)
// önceki sayfa unmount olur. Infinite sorgu dönüşte bayatsa YÜKLÜ TÜM SAYFALARI seri çeker
// (query-core infiniteQueryBehavior) — 9–25 sayfalık Siparişler'de saniyelerce istek.
// Liste ayrılırken sorgunun BAŞKA GÖZLEMCİSİ KALMADIYSA önbellek ilk sayfaya kırpılır:
//  · Dönüş tazelik penceresinde (15 sn) → istek yok, ilk sayfa önbellekten çizilir.
//  · Dönüş bayatsa → TEK istek (eskiden yüklü sayfa sayısı kadar).
// Başka sekmede aynı liste açıksa (gözlemci var) kırpılmaz: o sekmenin kaydırması bozulmaz.
// `dataUpdatedAt` ve `isInvalidated` KORUNUR — kırpma veriyi "taze" yapmaz.
// Gözlemci sayımı bir sonraki makro göreve ertelenir: unmount'ta sorgu gözlemcisinin
// ayrılma sırası bu effect'e göre garanti değil; StrictMode'un anlık yeniden bağlanması da
// bu sayede kırpma yaptırmaz.
// Bekçi: useDataTable.remount.test.tsx.
// =============================================================================

/** Sorgunun önbelleğini ilk sayfaya kırpar (gözlemcisi yoksa, çekmiyorsa, >1 sayfaysa). */
export function trimInfiniteToFirstPage(qc: QueryClient, queryKey: QueryKey): boolean {
  const q = qc.getQueryCache().find({ queryKey, exact: true });
  if (!q || q.getObserversCount() > 0 || q.state.fetchStatus === "fetching") return false;
  const data = q.state.data as { pages?: unknown[]; pageParams?: unknown[] } | undefined;
  if (!data?.pages || data.pages.length <= 1) return false;
  const wasInvalidated = q.state.isInvalidated;
  qc.setQueryData(
    queryKey,
    { ...data, pages: data.pages.slice(0, 1), pageParams: (data.pageParams ?? []).slice(0, 1) },
    { updatedAt: q.state.dataUpdatedAt },
  );
  if (wasInvalidated) q.invalidate();
  return true;
}

/** Bileşen ayrılınca (ya da anahtar değişince) eski anahtarın önbelleğini kırpar. */
export function useTrimInfiniteOnLeave(queryKey: QueryKey): void {
  const qc = useQueryClient();
  const keyStr = JSON.stringify(queryKey);
  useEffect(
    () => () => {
      const key = JSON.parse(keyStr) as QueryKey;
      setTimeout(() => trimInfiniteToFirstPage(qc, key), 0);
    },
    [qc, keyStr],
  );
}
