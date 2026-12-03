import { useEffect, useRef } from "react";
import { useTabId } from "./tab-active";

/**
 * Sekme başına "kaydedilmemiş değişiklik" defteri (2026-12-03).
 *
 * Neden: menü varsayılan olarak AKTİF sekmede yerinde açıyor (`use-tab-target.ts`,
 * `tabs.openMode = "same"`); yerinde gezinme sayfayı unmount eder ve sekmedeki
 * kaydedilmemiş form sessizce çöpe gider. Formlar kirliliklerini buraya bildirir,
 * yerinde gezinen ve sekme kapatan yollar (`unsaved-guard.ts`) önce burayı sorar.
 *
 * ⚠️ Bu dosya `@/store/tabs`ı IMPORT ETMEZ: içerik sayfaları bunu import eder ve
 * store → tab-routers → content-routes → sayfa döngüsü kurulurdu (3bb7dd12 dersi).
 * Sekme kimliği `useTabId()` context'inden gelir; sekme dışı (test, gömülü) `null`.
 */

interface Entry {
  tabId: string | null;
  label?: string;
}

const entries = new Map<symbol, Entry>();

/** Bu sekmede kirli formların etiketleri (tekil, kayıt sırasıyla); etiketsiz kayıt "" döner. */
export function unsavedLabels(tabId: string): string[] {
  const out: string[] = [];
  for (const e of entries.values()) {
    if (e.tabId !== tabId) continue;
    const label = e.label ?? "";
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

export function isTabUnsaved(tabId: string): boolean {
  for (const e of entries.values()) if (e.tabId === tabId) return true;
  return false;
}

/** Uygulamanın herhangi bir yerinde (sekme dışı dahil) kaydedilmemiş form var mı — pencere kapanışı için. */
export function hasAnyUnsaved(): boolean {
  return entries.size > 0;
}

/** YALNIZ testler için: önceki testten sızan kayıtları sil. */
export function resetUnsavedForTests(): void {
  entries.clear();
}

/**
 * Formun kirliliğini bulunduğu sekmeye bağlar. `dirty` false olduğunda (kaydet
 * başarılı → `reset`, diyalog kapandı) ve bileşen unmount olduğunda kayıt silinir.
 * Dialog formlarında `open && isDirty` geçin: kapalı diyalogun formu da mount kalır.
 */
export function useUnsavedChanges(dirty: boolean, label?: string): void {
  const tabId = useTabId();
  const keyRef = useRef<symbol | null>(null);
  if (keyRef.current === null) keyRef.current = Symbol("unsaved");
  useEffect(() => {
    if (!dirty) return;
    const key = keyRef.current!;
    entries.set(key, { tabId, label });
    return () => {
      entries.delete(key);
    };
  }, [dirty, tabId, label]);
}
