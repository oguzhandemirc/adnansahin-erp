// =============================================================================
// BEKÇİ — pencere kapanış sorusu güncelleme kurulumunu BEKLETMEZ (2026-12-03)
// =============================================================================
// `electron/unload-guard.ts`: renderer kirli formda `beforeunload`ı iptal edince
// ana süreç soru sorar. Güncelleme kurulumu (`updater:install`) bayrağı açar ve
// kapanış SORUSUZ geçer — soru NSIS'le çakışıp kurulumu yarım bırakmasın.
//  m1 bayrak yokken soru sorulur; "Vazgeç" kapanmayı durdurur, "at" geçirir
//  m2 bayrak açıkken soru YOK, kapanış geçer
//  m3 bayrak 30 sn sonra kendiliğinden kapanır (kurulum başlamadıysa koruma döner)
//  m4 `updater:install` bayrağı `quitAndInstall`dan ÖNCE açar (kaynak sırası)
// ⭐ NEGATİF SONDA (ölçüldü 2026-12-03):
//  ⑨ handler'daki bypass dalı silinince m2 KIRMIZI (1/4).
//  ⑩ updater.ipc.ts'ten `allowUnloadWithoutPrompt()` satırı silinince m4 KIRMIZI (1/4).
// =============================================================================
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const showMessageBoxSync = vi.fn();
vi.mock("electron", () => ({ dialog: { showMessageBoxSync } }));

const { attachUnloadGuard, allowUnloadWithoutPrompt, unloadBypassActive, resetUnloadGuardForTests } = await import(
  "../../electron/unload-guard"
);

type Handler = (event: { preventDefault: () => void }) => void;

function fakeWindow() {
  let handler: Handler | null = null;
  const win = {
    isDestroyed: () => false,
    webContents: {
      on: (name: string, cb: Handler) => {
        if (name === "will-prevent-unload") handler = cb;
      },
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- BrowserWindow'un yalnız kullanılan yüzü
  attachUnloadGuard(() => win as any);
  return () => {
    const preventDefault = vi.fn();
    handler!({ preventDefault });
    return preventDefault;
  };
}

beforeEach(() => {
  resetUnloadGuardForTests();
  showMessageBoxSync.mockReset();
});

describe("unload-guard", () => {
  it("m1 · bayrak yokken sorar; Vazgeç durdurur, at ve devam et geçirir", () => {
    const fire = fakeWindow();
    showMessageBoxSync.mockReturnValueOnce(0);
    expect(fire()).not.toHaveBeenCalled();
    showMessageBoxSync.mockReturnValueOnce(1);
    expect(fire()).toHaveBeenCalledTimes(1);
    expect(showMessageBoxSync).toHaveBeenCalledTimes(2);
  });

  it("m2 · güncelleme kurulurken soru yok, kapanış geçer", () => {
    const fire = fakeWindow();
    allowUnloadWithoutPrompt();
    expect(fire()).toHaveBeenCalledTimes(1);
    expect(showMessageBoxSync).not.toHaveBeenCalled();
  });

  it("m3 · bayrak 30 sn sonra kapanır", () => {
    allowUnloadWithoutPrompt(1_000);
    expect(unloadBypassActive(1_000 + 29_999)).toBe(true);
    expect(unloadBypassActive(1_000 + 30_000)).toBe(false);
  });

  it("m4 · updater:install bayrağı quitAndInstall'dan ÖNCE açar", () => {
    const src = readFileSync(path.resolve(__dirname, "../../electron/ipc/updater.ipc.ts"), "utf8");
    const block = src.slice(src.indexOf('ipcMain.on("updater:install"'));
    const allow = block.indexOf("allowUnloadWithoutPrompt()");
    const quit = block.indexOf("quitAndInstall(");
    expect(allow).toBeGreaterThan(0);
    expect(allow).toBeLessThan(quit);
  });
});
