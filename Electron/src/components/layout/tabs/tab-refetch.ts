import { useEffect, useRef } from "react";
import { useQueryClient, type Query, type QueryKey } from "@tanstack/react-query";
import { useActiveTabSource, useTabId } from "./tab-active";

// =============================================================================
// SEKME GEÇİŞİNDE TAZELEME — kim, neyi çeker (2026-12-03)
// =============================================================================
// Sekmeler kapanana dek mount kalır ⇒ `type:"active"` filtresi GİZLİ sekmelerin sorgularını da
// yakalar. Infinite sorgu refetch'te YÜKLÜ TÜM SAYFALARI seri çeker (query-core
// infiniteQueryBehavior); sahada (2026-12-03) Siparişler'in 9–25 sayfası her sekme geçişinde
// 1–2 sn içinde, kullanıcı o sekmede bile değilken çekiliyordu.
// Çözüm iki parça:
//  · Global tazeleme (TabHost) şu infinite sorguları DIŞLAR: tablo listesi (meta işaretli —
//    kendi sekmesi etkinleşince kendisi tazelenir) ve birden çok sayfası yüklü her infinite.
//    Tek sayfalı infinite (bildirim kutusu, kısa geçmiş listeleri) bugünkü gibi tek istekle tazelenir.
//  · Tablo listesi (`useDataTable`) kendi sekmesi etkinleşince ve bayatsa TÜM sayfalarıyla
//    tazelenir — "yalnız ilk sayfa" yapılmaz (alttaki sayfalar eski satır gösterirdi).
// İnfinite OLMAYAN sorgular bugünkü gibi (K21: başka istemcinin kaydı ≤30 sn'de görünür).
// Bekçi: tab-refetch.test.tsx.
// =============================================================================

/** `useDataTable` sorgusunun meta işareti: bu sorgu sekme tazelemesini KENDİ yapar. */
export const OWN_TAB_REFRESH_META = "ownTabRefresh";

/** Global sekme geçişi tazelemesi bu sorguyu çekmeli mi? (`queryType` query-core 5.x getter'ı) */
export function refetchOnAnyTabSwitch(query: Query): boolean {
  if (query.meta?.[OWN_TAB_REFRESH_META] === true) return false;
  if (query.queryType !== "infinite") return true;
  const pages = (query.state.data as { pages?: unknown[] } | undefined)?.pages;
  return (pages?.length ?? 0) <= 1;
}

/**
 * SEKMEYE DÖNÜŞ = SAYFAYA DÖNÜŞ (K21, 2026-09-23): sekmeler kapanana kadar bağlı kaldığı için
 * `refetchOnMount` dönüşte hiç tetiklenmiyor; başka istemcinin kaydı sekme açık kaldıkça
 * görünmüyordu (e2e TZ sondası). Etkin sekme değişince BAYAT (tazelik süresini aşmış) ve etkin
 * sorgular yeniden çekilir — taze olanlar çekilmez, yani 30 sn içindeki gidip gelmeler bedelsiz.
 * ⚠️ Tablo listeleri ve çok sayfalı infinite sorgular DIŞLANIR (2026-12-03, `refetchOnAnyTabSwitch`).
 * TabHost'tan etkin sekme kimliğiyle çağrılır.
 */
export function useRefetchStaleOnTabActivate(activeId: string | null): void {
  const qc = useQueryClient();
  const prevId = useRef(activeId);
  useEffect(() => {
    if (prevId.current === activeId) return;
    prevId.current = activeId;
    void qc.refetchQueries({ type: "active", stale: true, predicate: refetchOnAnyTabSwitch });
  }, [activeId, qc]);
}

/**
 * Bu sorgunun bulunduğu sekme ETKİNLEŞİNCE sorgu bayatsa (tazelik süresi doldu ya da
 * invalidate edildi) yeniden çekilir — tüm yüklü sayfalarıyla. Etkin sekme kaynağına effect
 * içinde abone olunur: sekme geçişi bu bileşeni RENDER ETMEZ.
 * Sekme sistemi dışında (`useTabId() === null`) hiçbir şey yapmaz.
 * `type:"active"`: kapalı (`enabled:false`) sorgu çekilmez.
 */
export function useRefetchStaleOnOwnTabActivate(queryKey: QueryKey, staleTime: number): void {
  const tabId = useTabId();
  const source = useActiveTabSource();
  const qc = useQueryClient();
  const keyStr = JSON.stringify(queryKey);
  useEffect(() => {
    if (tabId === null || source === null) return;
    const key = JSON.parse(keyStr) as QueryKey;
    return source.subscribe((activeId) => {
      if (activeId !== tabId) return;
      const q = qc.getQueryCache().find({ queryKey: key, exact: true });
      if (!q || !q.isStaleByTime(staleTime)) return;
      void qc.refetchQueries({ queryKey: key, exact: true, type: "active" });
    });
  }, [tabId, source, qc, keyStr, staleTime]);
}
