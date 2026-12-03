import { useTabsStore } from "@/store/tabs";
import { tabPathname } from "./tab-meta";
import { idsToClose, type CloseScope } from "./tab-close";
import { isTabUnsaved, unsavedLabels } from "./unsaved-changes";

/**
 * Kaydedilmemiş form KAPISI (2026-12-03) — aktif sekmeyi yerinde değiştiren üst
 * düzey gezinme ve sekme kapatma önce buradan geçer. Kirli form yoksa bugünkü
 * davranış AYNEN ve SENKRON koşar; varsa `UnsavedChangesDialog` sorulur.
 *
 * Kalıp tarayıcı/VS Code: yerinde gezinmede birincil seçenek veriyi KORUYAN
 * yoldur ("Yeni sekmede aç" — eski sekme ve formu olduğu gibi kalır); veriyi atan
 * seçenek yıkıcı stilde ve açık adla durur; Esc/Vazgeç hiçbir şeyi değiştirmez.
 */

export type UnsavedChoice = "new-tab" | "discard" | "cancel";

export interface UnsavedTabInfo {
  title: string;
  labels: string[];
}

export type UnsavedRequest =
  | { kind: "navigate"; labels: string[] }
  | { kind: "close"; tabs: UnsavedTabInfo[] };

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
 * `navigateActive`in korumalı biçimi — ÜST DÜZEY gezinmeler (menü same-mod, komut
 * paleti, bildirim, üst çubuk, `g`+harf kısayolu …) bunu çağırır. Sayfanın KENDİ
 * akışı (kaydet → detaya git, form "Vazgeç") çıplak `navigateActive` kullanır:
 * orada form bilerek bırakılıyor.
 */
export function guardedNavigateActive(path: string, opts?: { state?: unknown }): void {
  const store = useTabsStore.getState();
  const active = store.tabs.find((t) => t.id === store.activeId);
  // Aynı sayfa içinde (yalnız sorgu/state) sayfa unmount olmaz → sorma.
  if (!active || active.path === tabPathname(path) || !isTabUnsaved(active.id)) {
    store.navigateActive(path, opts);
    return;
  }
  void askUnsaved({ kind: "navigate", labels: unsavedLabels(active.id) }).then((choice) => {
    const s = useTabsStore.getState();
    // Yol başka sekmede açıksa ona odaklanır (çoğaltma yok), değilse yeni sekme;
    // kirli sekme her iki durumda da olduğu gibi kalır.
    if (choice === "new-tab") s.openTab(path, opts?.state !== undefined ? { state: opts.state } : undefined);
    else if (choice === "discard") s.navigateActive(path, opts);
  });
}

/**
 * Kapatılacak sekmelerden kirli olanlar varsa onay ister; onaylanırsa (ya da kirli
 * yoksa hemen) `close` koşar. Tekli ve toplu kapatma aynı kapıdan geçer.
 */
export function guardTabClose(scope: CloseScope, anchorId: string | null, close: () => void): void {
  const { tabs } = useTabsStore.getState();
  const ids = idsToClose(tabs, anchorId, scope);
  const dirty = tabs.filter((t) => ids.includes(t.id) && isTabUnsaved(t.id));
  if (dirty.length === 0) {
    close();
    return;
  }
  const info = dirty.map((t) => ({ title: t.title, labels: unsavedLabels(t.id) }));
  void askUnsaved({ kind: "close", tabs: info }).then((choice) => {
    if (choice === "discard") close();
  });
}
