import { useEffect, useRef } from "react";
import { deliveryIdFromTag, desktopTag, isForeground, pickFreshDeliveries, routeNotices } from "./inbox-model";
import type { InboxItem } from "./types";

interface Options {
  userId: string | null;
  /** Yoklanan ilk sayfa; null = henüz yüklenmedi. */
  firstPageItems: readonly InboxItem[] | null;
  /** Üretim şalteri; kapalıyken köşe bildirimi yok. */
  enabled: boolean;
  /** Tek bildirimin köşe bildirimine tıklandı. */
  onOpenItem: (item: InboxItem) => void;
  /** Özet köşe bildirimine tıklandı. */
  onOpenSummary: () => void;
  /** Pencere öndeyken gelen yeniler (uygulama içi baloncuk); verilmezse önde de hiçbir şey gösterilmez. */
  onInApp?: (items: InboxItem[]) => void;
}

function desktopApi() {
  return typeof window !== "undefined" ? window.api?.desktopNotification : undefined;
}

function foregroundNow(): boolean {
  return typeof document !== "undefined" && isForeground(document);
}

/**
 * Yeni gelen bildirimleri gösterir. Yenilik kararı `pickFreshDeliveries`te (ilk yükleme yağmursuz, her
 * teslim bir kez), yer kararı `routeNotices`te: pencere önde → uygulama içi baloncuk (`onInApp`); arkada →
 * işletim sistemi köşesi (yalnız masaüstü uygulaması; web panelinde `window.api` yok). Köşe bildirimine
 * tıklanınca main pencereyi öne getirir.
 */
export function useDesktopNotices({ userId, firstPageItems, enabled, onOpenItem, onOpenSummary, onInApp }: Options): void {
  const seenRef = useRef<Set<string> | null>(null);
  const shownRef = useRef(new Map<string, InboxItem>());
  const handlersRef = useRef({ onOpenItem, onOpenSummary, onInApp });
  handlersRef.current = { onOpenItem, onOpenSummary, onInApp };

  // Oturum değişince görülenler sıfırlanır: yeni kişinin ilk yüklemesi yine yağmursuzdur.
  useEffect(() => {
    seenRef.current = null;
    shownRef.current.clear();
  }, [userId]);

  useEffect(() => {
    if (!firstPageItems) return;
    const { fresh, seen } = pickFreshDeliveries(seenRef.current, firstPageItems, enabled);
    seenRef.current = seen;
    if (fresh.length === 0) return;
    const { inApp, desktop } = routeNotices(fresh, foregroundNow());
    if (inApp.length > 0) handlersRef.current.onInApp?.(inApp);
    const api = desktopApi();
    if (!api) return;
    for (const n of desktop) {
      if (n.type === "single") shownRef.current.set(n.item.id, n.item);
      const opts =
        n.type === "single"
          ? { title: n.item.title, body: n.item.body, tag: desktopTag(n) }
          : { title: `${n.count} yeni bildirim`, body: "Görmek için tıklayın.", tag: desktopTag(n) };
      void api.show(opts).catch(() => undefined);
    }
  }, [firstPageItems, enabled]);

  useEffect(() => {
    const api = desktopApi();
    if (!api) return;
    return api.onClicked((tag) => {
      const id = deliveryIdFromTag(tag);
      const item = id ? shownRef.current.get(id) : undefined;
      if (item) handlersRef.current.onOpenItem(item);
      else handlersRef.current.onOpenSummary();
    });
  }, []);
}
