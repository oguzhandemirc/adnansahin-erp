// Köşe bildirimi ana süreç işleyicisi (`electron/ipc/desktop-notification.ipc.ts`), `electron` mock'lu.
// KÖK NEDEN (2026-12-04, "bastığımda yalnız kapanıyordu"): Windows köşe bildirimi süre dolunca `close` yayar ama
// Eylem Merkezi'nde durur; referans `close`ta bırakılınca nesne çöp toplanıyor, oradan yapılan tık hiçbir şey
// açmıyordu. Bu bekçi: `close` sonrası referans TUTULUR, tık pencereyi öne getirip etiketi renderer'a yollar,
// tavan aşılınca en eski bırakılır.
//
// NEGATİF SONDA (koşuldu, geri alındı): `n.on("close", release)` geri eklendi → "close sonrası tutulur" kırmızı (1).
import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = () => void;
class FakeNotification {
  static instances: FakeNotification[] = [];
  static isSupported = () => true;
  handlers = new Map<string, Handler>();
  constructor(public opts: unknown) {
    FakeNotification.instances.push(this);
  }
  on(ev: string, h: Handler) {
    this.handlers.set(ev, h);
    return this;
  }
  show() {}
  emit(ev: string) {
    this.handlers.get(ev)?.();
  }
}

const send = vi.fn();
const focus = vi.fn();
const win = {
  isDestroyed: () => false,
  isMinimized: () => false,
  isVisible: () => true,
  restore: vi.fn(),
  show: vi.fn(),
  focus,
  webContents: { send },
};
let showHandler: ((event: unknown, raw: unknown) => boolean) | null = null;

vi.mock("electron", () => ({
  Notification: FakeNotification,
  BrowserWindow: { fromWebContents: () => win },
  ipcMain: {
    handle: (ch: string, fn: (event: unknown, raw: unknown) => boolean) => {
      if (ch === "desktop-notification:show") showHandler = fn;
    },
  },
}));

const mod = await import("../../electron/ipc/desktop-notification.ipc");
mod.registerDesktopNotificationIpc();

function showOne(tag: string): FakeNotification {
  const ok = showHandler?.({ sender: {} }, { title: "Yeni sipariş", body: "Ayşe · SIP-1", tag });
  expect(ok).toBe(true);
  const n = FakeNotification.instances.at(-1);
  if (!n) throw new Error("bildirim kurulmadı");
  return n;
}

beforeEach(() => {
  send.mockReset();
  focus.mockReset();
});

describe("köşe bildirimi ana süreç", () => {
  it("körlük zemini: işleyici kaydoldu", () => {
    expect(showHandler).not.toBeNull();
  });

  it("⭐ süre dolup `close` gelse de referans TUTULUR; sonra tık pencereyi öne getirip etiketi yollar", () => {
    const before = mod.liveNotificationCount();
    const n = showOne("teslim:a");
    expect(mod.liveNotificationCount()).toBe(before + 1);
    n.emit("close");
    expect(mod.liveNotificationCount()).toBe(before + 1);
    n.emit("click");
    expect(focus).toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith("desktop-notification:clicked", "teslim:a");
    expect(mod.liveNotificationCount()).toBe(before);
  });

  it("tavan aşılınca en eski bırakılır (sınırsız büyümez)", () => {
    for (let i = 0; i < mod.MAX_LIVE_NOTIFICATIONS + 5; i++) showOne(`teslim:t${i}`);
    expect(mod.liveNotificationCount()).toBe(mod.MAX_LIVE_NOTIFICATIONS);
  });
});
