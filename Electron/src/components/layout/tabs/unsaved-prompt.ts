import { isTabUnsaved, unsavedLabels } from "./unsaved-changes";

/**
 * Kaydedilmemiş değişiklik SORUSU — istek/cevap kanalı (store'suz).
 *
 * ⚠️ `@/store/tabs`ı IMPORT ETMEZ: `PageHeader` (her içerik sayfası) geri tuşu için
 * `confirmLeave`i buradan alır; store importu store → tab-routers → content-routes
 * döngüsü kurardı. Store'a muhtaç kapılar (`guardedNavigateActive`, sekme kapatma,
 * çıkış) `unsaved-guard.ts`te.
 *
 * Soru türleri ve seçenekleri `UnsavedChangesDialog` çizer:
 *  navigate → Yeni sekmede aç (birincil) · Değişiklikleri at ve geç · Vazgeç
 *  leave    → Değişiklikleri at ve geç · Vazgeç   (geri tuşu: yeni sekme anlamsız)
 *  dismiss  → Değişiklikleri at ve kapat · Formda kal (odaklı)   (form diyaloğunun Esc/İptal/X/dış tık)
 *  close    → Kapat · Vazgeç
 *  logout   → Çıkış yap · Vazgeç
 *  install  → Güncellemeyi şimdi kur · Sonra
 * "discard" her türde veriyi atan onaydır.
 */

export type UnsavedChoice = "new-tab" | "discard" | "cancel";

export interface UnsavedTabInfo {
  title: string;
  labels: string[];
}

export type UnsavedRequest =
  | { kind: "navigate"; labels: string[] }
  | { kind: "leave" | "dismiss"; labels: string[] }
  | { kind: "close" | "logout" | "install"; tabs: UnsavedTabInfo[] };

interface Pending {
  request: UnsavedRequest;
  resolve: (choice: UnsavedChoice) => void;
}

let pending: Pending | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Diyalog sunucusunun aboneliği (useSyncExternalStore). */
export function subscribeUnsavedRequest(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getUnsavedRequest(): UnsavedRequest | null {
  return pending?.request ?? null;
}

export function answerUnsavedRequest(choice: UnsavedChoice): void {
  const p = pending;
  if (!p) return;
  pending = null;
  emit();
  p.resolve(choice);
}

/**
 * Kullanıcıya sor. Diyalog sunucusu mount değilse (sekme kabuğu dışı) "cancel" —
 * FAIL-CLOSED: soramadığımız veriyi sessizce atmayız. Yeni soru eskisini iptal eder.
 */
export function askUnsaved(request: UnsavedRequest): Promise<UnsavedChoice> {
  if (listeners.size === 0) return Promise.resolve("cancel");
  if (pending) answerUnsavedRequest("cancel");
  return new Promise((resolve) => {
    pending = { request, resolve };
    emit();
  });
}

/**
 * Sekmenin içinden ÇIKAN geri hareketi (PageHeader geri oku / kırıntı, Alt+←,
 * fare geri tuşu): sekme kirliyse "at ve geç / vazgeç" sorar, değilse hemen geçer.
 * Sekme kimliği yoksa (sekme sistemi dışı) bugünkü gibi geçer.
 */
export function confirmLeave(tabId: string | null, proceed: () => void): void {
  if (!tabId || !isTabUnsaved(tabId)) {
    proceed();
    return;
  }
  void askUnsaved({ kind: "leave", labels: unsavedLabels(tabId) }).then((choice) => {
    if (choice === "discard") proceed();
  });
}
