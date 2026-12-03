import { dialog, type BrowserWindow } from "electron";

/**
 * Pencere kapanışı / yenilemesi ve kaydedilmemiş form (2026-12-03).
 *
 * Renderer kirli form varken `beforeunload`ı iptal eder (`UnsavedChangesDialog`).
 * Electron bunu SESSİZCE uygular: soru yoksa pencere kapanmaz/yenilenmez ve
 * kullanıcı nedenini bilemez. `will-prevent-unload`da kendi sorumuzu sorarız;
 * "Değişiklikleri at" ⇒ `preventDefault` = yine de kapat.
 *
 * ⚠️ GÜNCELLEME KURULUMU soru SORMAZ: `quitAndInstall` kurulumcuyu başlatıp
 * uygulamayı kapatır; kapanış burada bekletilirse NSIS çalışan uygulamayla
 * çakışır, kurulum yarım kalır. Soru renderer'da kurulumdan ÖNCE sorulur
 * (`UpdateGate` / `guardedInstall`); `updater:install` bu bayrağı açar.
 * Kurulum başlamazsa (Windows izninde "Hayır") pencere ayakta kalır — bayrak
 * `BYPASS_MS` sonra kendiliğinden kapanır ki sonraki kapanış yine korunsun.
 */
const BYPASS_MS = 30_000;
let bypassUntil = 0;

export function allowUnloadWithoutPrompt(now: number = Date.now()): void {
  bypassUntil = now + BYPASS_MS;
}

/** Saf karar: kapanış SORULMADAN mı geçmeli? (bekçi bunu ölçer) */
export function unloadBypassActive(now: number = Date.now()): boolean {
  return now < bypassUntil;
}

/** YALNIZ testler için. */
export function resetUnloadGuardForTests(): void {
  bypassUntil = 0;
}

export function attachUnloadGuard(getWindow: () => BrowserWindow | null): void {
  const win = getWindow();
  if (!win) return;
  win.webContents.on("will-prevent-unload", (event) => {
    if (unloadBypassActive()) {
      event.preventDefault();
      return;
    }
    const w = getWindow();
    if (!w || w.isDestroyed()) {
      event.preventDefault();
      return;
    }
    const choice = dialog.showMessageBoxSync(w, {
      type: "warning",
      buttons: ["Vazgeç", "Değişiklikleri at ve devam et"],
      defaultId: 0,
      cancelId: 0,
      title: "Kaydedilmemiş değişiklikler var",
      message: "Kaydedilmemiş değişiklikler var",
      detail: "Açık bir formda kaydedilmemiş değişiklik var. Devam ederseniz bu değişiklikler kaybolur.",
    });
    if (choice === 1) event.preventDefault();
  });
}
