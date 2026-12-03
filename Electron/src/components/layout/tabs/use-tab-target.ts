import { useCallback, type MouseEvent } from "react";
import { useTabsStore } from "@/store/tabs";
import { useTabOpenMode } from "@/providers/PreferencesProvider";
import type { TabOpenMode } from "@/types/preferences";
import { tabPathname } from "./tab-meta";
import { guardedNavigateActive } from "./unsaved-guard";

interface ClickLike {
  button?: number;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

/** Olay yeni sekme mi istiyor? shift / ctrl / cmd / orta tık / sağ tık. */
function wantsNewTab(e?: ClickLike): boolean {
  if (!e) return false;
  return Boolean(e.shiftKey || e.ctrlKey || e.metaKey || e.button === 1 || e.button === 2);
}

/**
 * Bir hedefi açmak için olay-duyarlı fonksiyon:
 *  - sol tık → aktif sekmede yerinde aç
 *  - shift / ctrl / cmd / orta tık / sağ tık → yeni sekme
 */
export function useOpenTarget() {
  const openTab = useTabsStore((s) => s.openTab);

  return (path: string, e?: ClickLike, state?: unknown) => {
    if (wantsNewTab(e)) {
      // Sağ tık (button 2) / orta tık (button 1) → odaklanmadan arka planda aç:
      // kullanıcı mevcut ekranda kalır, peş peşe birden çok sekme açabilir.
      // shift/ctrl/cmd ile sol tık ise kasıtlı "oraya götür" → ön plana al.
      const background = e?.button === 1 || e?.button === 2;
      openTab(path, { forceNew: true, state, background });
    } else guardedNavigateActive(path, { state });
  };
}

/**
 * ÜST DÜZEY gezinmenin sol tık açıcısı (menü, komut paleti, bildirim, okutma
 * sonucu …) — kullanıcının sekme tercihine göre:
 *  - `same` → yol başka bir sekmede zaten açıksa ONA odaklan (çoğaltma yok, o
 *    sekmenin filtresi/kaydırması korunur); değilse AKTİF sekmede yerinde aç.
 *  - `new`  → yol açıksa odaklan, değilse yeni sekme (2026-08-17 davranışı).
 * İki modda da `openTab` yol tekilleştirmesi aynıdır; fark yalnız "açık değilse".
 */
export function openTopLevel(path: string, mode: TabOpenMode, opts?: { state?: unknown }): void {
  const store = useTabsStore.getState();
  const state = opts?.state;
  const openOpts = state !== undefined ? { state } : undefined;
  if (mode === "new") {
    store.openTab(path, openOpts);
    return;
  }
  const pathname = tabPathname(path);
  if (store.tabs.some((t) => t.path === pathname)) store.openTab(path, openOpts);
  // Yerinde gezinme kaydedilmemiş formu ezmesin: kirliyse sorar (`unsaved-guard.ts`).
  else guardedNavigateActive(path, openOpts);
}

/** `openTopLevel`in tercihi okuyan hook biçimi — `(path, opts?) => void`. */
export function useTopLevelOpen() {
  const mode = useTabOpenMode();
  return useCallback(
    (path: string, opts?: { state?: unknown }) => openTopLevel(path, mode, opts),
    [mode],
  );
}

/**
 * ÜST DÜZEY HEDEF açıcı (kenar menüsü öğesi).
 *
 * 2026-12-03 kullanıcı kararı: VARSAYILAN AYNI SEKME. "Her tıkladığımda yeni sekme
 * açıyor; varsayılan tek sekme açsın, sağ tık / Ctrl/Cmd/Shift + tık yeni sekme
 * açsın, aç/kapat yapılabilsin." → sol tık `useTopLevelOpen` (tercih:
 * Kullanıcı Tercihleri → Çalışma Tercihleri; `tabs.openMode`), değiştirici tuş /
 * orta tık / sağ tık her iki modda yeni sekme.
 *
 * Önceki karar (2026-08-17, `new` modu olarak yaşar): sol tık hedefi aktif sekmede
 * açınca açık iş emri listesi o sekmeden düşüyor, dönüşte filtre/kaydırma
 * kayboluyordu. `same` modu bunu YARIYA kadar korur: hedef başka sekmede açıksa
 * ona odaklanır (o sekmenin durumu yerinde kalır); yalnız aktif sekmedeki sayfa
 * değişir. Dönüşte uzun liste yüklü tüm sayfaları seri çekmesin diye
 * `useDataTable` ayrılırken önbelleği ilk sayfaya kırpar (`trim-infinite-cache.ts`).
 */
export function useTabTarget(path: string) {
  const open = useOpenTarget();
  const openTop = useTopLevelOpen();
  return {
    onClick: (e: MouseEvent) => {
      if (wantsNewTab(e)) {
        open(path, e);
        return;
      }
      openTop(path);
    },
    onAuxClick: (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
        open(path, e);
      }
    },
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      open(path, { button: 2 });
    },
  };
}

/**
 * HUB KARTI hedefi — "yerinde in, sağ tıkla yeni sekmede aç" (2026-08-22 kullanıcı
 * kararı).
 *
 * `useTabTarget` ile FARKI ve neden ikisi bir arada duruyor: kenar menüsü bir
 * BAŞKA İŞE geçiştir (davranışı kullanıcı tercihine bağlı, 2026-12-03; açık
 * sekmeye odaklanır), hub kartı ise AYNI İŞİN bir adımıdır ve tercihten bağımsız:
 * Operasyon hub'ından Envanter'e inmek, listeden detaya inmekle aynı zincirdir.
 * Kart da sekme açınca iki şey birden bozuluyordu: (1) her tık yeni sekme →
 * şerit doluyor, (2) yeni sekmenin geçmişi TEK girişlik olduğu için geri oku
 * sekme geçmişi yerine breadcrumb yedeğine düşüyordu — kullanıcı bunu "geri
 * gitmiyor" diye görüyordu (yalnız hub'lı ekranlarda).
 *
 * Sözleşme: sol tık → AKTİF sekmede yerinde · shift/ctrl/cmd + sol tık ve orta
 * tık → yeni sekme (öne/arkaya, `useOpenTarget` kuralı) · SAĞ TIK → arka planda
 * yeni sekme (peş peşe birkaç kart açmak için; kullanıcı hub'da kalır).
 */
export function useDrillTarget(path: string) {
  const open = useOpenTarget();
  return {
    onClick: (e: MouseEvent) => open(path, e),
    onAuxClick: (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
        open(path, e);
      }
    },
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      open(path, { button: 2 });
    },
  };
}
