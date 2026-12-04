import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useHideCancelledInUrl } from "@/hooks/useHideCancelled";

/** URL'de duran "Tamamlananlar dahil" anahtarı — filtre kaydına ve kayıtlı görünüme girer. */
export const SHOW_COMPLETED_PARAM = "showCompleted";

/**
 * Özet şeridinin kapsam etiketi ("hangi kümeyi sayıyorum?"). Tamamlananlar gizliyken (varsayılan)
 * "TÜM" demek yanlış olur → "AÇIK SİPARİŞLER". Durum filtresi seçiliyse sunucu gizlemeyi
 * uygulamaz (bkz. hidden-status.helper), o zaman etiket de "TÜM"e döner.
 */
export function orderStatsScopeLabel(sp: URLSearchParams): string {
  if (sp.get("dateFrom") || sp.get("dateTo")) return "SEÇİLİ TARİH ARALIĞI";
  if (sp.get(SHOW_COMPLETED_PARAM) !== "1" && !sp.get("filter[status]")) return "AÇIK SİPARİŞLER";
  return "TÜM SİPARİŞLER";
}

/**
 * Siparişler — "İptaller dahil" + "Tamamlananlar dahil" (2026-12-04 kullanıcı isteği):
 * ikisi de varsayılan KAPALI (iptal ve tamamlanan sipariş görünmez). Açılınca anahtar URL'e
 * yazılır (`?showCancelled=1` / `?showCompleted=1`); `orderPersistConfig.extraKeys` onu
 * kullanıcının filtre kaydına (`prefs.tableFilters.orders`, sunucuda, kullanıcı başına) taşır →
 * panel kapanıp açılınca da aynı kalır. Kaydı olmayan kullanıcı varsayılanla (ikisi gizli) başlar.
 *
 * Sunucuya GİZLEME isteği gider (`hideCancelled` / `hideCompleted`); parametresiz istek eski
 * davranışı korur (mobil etkilenmez). Durum filtresi seçiliyse sunucu gizlemeyi uygulamaz.
 */
export function useOrderListToggles() {
  const cancelled = useHideCancelledInUrl();
  const [sp, setSp] = useSearchParams();
  const showCompleted = sp.get(SHOW_COMPLETED_PARAM) === "1";
  const setShowCompleted = useCallback(
    (v: boolean) =>
      setSp(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (v) next.set(SHOW_COMPLETED_PARAM, "1");
          else next.delete(SHOW_COMPLETED_PARAM);
          return next;
        },
        { replace: true },
      ),
    [setSp],
  );
  const forceFilters = useMemo<Record<string, string>>(
    () => (showCompleted ? cancelled.forceFilters : { ...cancelled.forceFilters, hideCompleted: "true" }),
    [showCompleted, cancelled.forceFilters],
  );
  return {
    showCancelled: cancelled.showCancelled,
    setShowCancelled: cancelled.setShowCancelled,
    showCompleted,
    setShowCompleted,
    forceFilters,
  };
}
