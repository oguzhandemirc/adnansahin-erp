import { useTabsStore } from "@/store/tabs";
import { tabPathname } from "./tab-meta";
import { idsToClose, type CloseScope } from "./tab-close";
import { isTabUnsaved, unsavedLabels } from "./unsaved-changes";
import { canGoBackTab } from "./history-depth";
import { askUnsaved, confirmLeave, type UnsavedTabInfo } from "./unsaved-prompt";

/**
 * Kaydedilmemiş form KAPISI (2026-12-03) — aktif sekmeyi yerinde değiştiren üst
 * düzey gezinme, sekme kapatma, oturumu kapatma ve güncelleme kurulumu önce
 * buradan geçer. Kirli form yoksa bugünkü davranış AYNEN ve SENKRON koşar; varsa
 * `UnsavedChangesDialog` sorulur (soru kanalı `unsaved-prompt.ts`).
 *
 * Kalıp tarayıcı/VS Code: yerinde gezinmede birincil seçenek veriyi KORUYAN
 * yoldur ("Yeni sekmede aç" — eski sekme ve formu olduğu gibi kalır); veriyi atan
 * seçenek yıkıcı stilde ve açık adla durur; Esc/Vazgeç hiçbir şeyi değiştirmez.
 */

/** Kirli sekmeler (şerit sırasıyla, başlık + form adları) — toplu sorularda listelenir. */
export function unsavedTabsInfo(ids?: readonly string[]): UnsavedTabInfo[] {
  const { tabs } = useTabsStore.getState();
  return tabs
    .filter((t) => (!ids || ids.includes(t.id)) && isTabUnsaved(t.id))
    .map((t) => ({ title: t.title, labels: unsavedLabels(t.id) }));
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

/** Aktif sekmede bir adım geri (Alt+←, fare geri tuşu) — kirliyse "at ve geç / vazgeç" sorar. */
export function guardedBackActive(): void {
  const { activeId } = useTabsStore.getState();
  // Geri gidecek adım yoksa `backActive` hiçbir şey yapmaz → boşuna sorma.
  if (!activeId || !canGoBackTab(activeId)) return;
  confirmLeave(activeId, () => useTabsStore.getState().backActive());
}

/**
 * Kapatılacak sekmelerden kirli olanlar varsa onay ister; onaylanırsa (ya da kirli
 * yoksa hemen) `close` koşar. Tekli ve toplu kapatma aynı kapıdan geçer.
 */
export function guardTabClose(scope: CloseScope, anchorId: string | null, close: () => void): void {
  const ids = idsToClose(useTabsStore.getState().tabs, anchorId, scope);
  confirmBulk("close", unsavedTabsInfo(ids), close);
}

/**
 * KULLANICININ başlattığı çıkış (üst çubuk menüsü, komut paleti): oturum sınırı
 * bütün sekmeleri kapatır (`bindTabsToSession`), kirli olanların hepsi listelenir.
 * ⚠️ Zorunlu çıkışlar (401, boşta kalma, oturum süresi) sorulmaz — bekletilemezler.
 */
export function guardedLogout(logout: () => void): void {
  confirmBulk("logout", unsavedTabsInfo(), logout);
}

/**
 * KULLANICININ başlattığı güncelleme kurulumu (Ayarlar → Güncelleme). Kurulum
 * pencereyi kapatır; ana süreç o kapanışta artık soru SORMAZ (NSIS ile çakışmasın,
 * `electron/unload-guard.ts`) — soru burada, kurulumdan ÖNCE sorulur.
 */
export function guardedInstall(install: () => void): void {
  confirmBulk("install", unsavedTabsInfo(), install);
}

function confirmBulk(kind: "close" | "logout" | "install", dirty: UnsavedTabInfo[], proceed: () => void): void {
  if (dirty.length === 0) {
    proceed();
    return;
  }
  void askUnsaved({ kind, tabs: dirty }).then((choice) => {
    if (choice === "discard") proceed();
  });
}
