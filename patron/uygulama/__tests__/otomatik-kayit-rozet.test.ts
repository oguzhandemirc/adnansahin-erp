// Kendiliğinden bildirim kaydı + uygulama simgesi rozeti (2026-12-04).
//   Kayıt: izin sorulmamış → bir kez sorar + kaydeder · verilmiş → sessiz kaydeder (aynı belirteç + hesap 24 saatte
//   bir) · reddedilmiş → hiçbir şey · web/kapalı kapı → hiçbir şey · hata yutulur.
//   Rozet: okunmamış sayısı değişince simgeye yazılır, okununca 0; web'de ve kapalı kapıda native modüle dokunulmaz.
// NEGATİF SONDA (2026-12-04, geri alındı): `autoRegister`da REDDEDILDI dalı kaldırıldı → 1 ❌ (reddedilmiş);
// "soruldu" işareti okunmadı → 1 ❌ (Android yeniden sorma); `okunmamisAyarla`dan `writeIconBadge` çıkarıldı → 2 ❌;
// ön planda `shouldSetBadge: false` → 1 ❌; `registerNative`de `skip` kapısı kaldırıldı → 1 ❌.
import { Platform } from "react-native";
import type { PermissionState } from "../src/push/permission";
import type { RegisterOutcome, SkipToken } from "../src/push/register";

const mockSetBadge = jest.fn(async (_n: number) => true);
const mockHandler = jest.fn();
let mockToken = "ExponentPushToken[A]";
jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, status: "granted" })),
  requestPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: mockToken })),
  setBadgeCountAsync: (n: number) => mockSetBadge(n),
  setNotificationHandler: (h: unknown) => mockHandler(h),
}));
jest.mock("expo-device", () => ({ isDevice: true, deviceName: "Sonda" }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { extra: { eas: { projectId: "p1" }, nativePush: true } }, easConfig: undefined } }));
// Derleme kapısı açık (bildirimli paket) gibi davran.
jest.mock("../src/push/support", () => ({ ...jest.requireActual("../src/push/support"), NATIVE_PUSH_ETKIN: true }));

const { autoRegister, IZIN_SORULDU_ANAHTARI, SON_KAYIT_ANAHTARI, YENIDEN_KAYIT_MS } = require("../src/push/otomatik-kayit") as typeof import("../src/push/otomatik-kayit");
const { registerNative } = require("../src/push/register-native") as typeof import("../src/push/register-native");
const { writeIconBadge } = require("../src/push/rozet") as typeof import("../src/push/rozet");
const { okunduSonucu, okunmamisAyarla } = require("../src/state/bildirim-okunmamis") as typeof import("../src/state/bildirim-okunmamis");

function memoryStore() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, set: async (k: string, v: string) => void m.set(k, v) };
}

/** Kayıt sahtesi: belirteç `skip`te doğruysa ağa gitmez (gerçek `registerNative` davranışı), değilse "ağa" yazar. */
function deps(state: PermissionState, g: { os?: string; nativePush?: boolean; token?: string; store?: ReturnType<typeof memoryStore>; now?: number } = {}) {
  const store = g.store ?? memoryStore();
  const network: string[] = [];
  const register = jest.fn(async (skip: SkipToken): Promise<RegisterOutcome> => {
    const t = g.token ?? "ExponentPushToken[A]";
    if (skip(t)) return { kind: "DEGISMEDI", belirtec: t };
    network.push(t);
    return { kind: "KAYITLI", deviceId: "d1", belirtec: t };
  });
  const permission = jest.fn(async () => state);
  return { d: { os: g.os ?? "ios", nativePush: g.nativePush ?? true, permission, register, store, now: () => g.now ?? 1_000_000 }, store, network, register, permission };
}

describe("kendiliğinden bildirim kaydı", () => {
  it("⭐ izin sorulmamış → bir kez sorar (kayıt yolu) ve kaydeder; işaret + son kayıt yerelde", async () => {
    const x = deps("SORULMADI");
    await expect(autoRegister("t1:h1", x.d)).resolves.toBe("KAYITLI");
    expect(x.register).toHaveBeenCalledTimes(1);
    expect(x.network).toEqual(["ExponentPushToken[A]"]);
    expect(x.store.m.get(IZIN_SORULDU_ANAHTARI)).toBe("1");
    expect(JSON.parse(x.store.m.get(SON_KAYIT_ANAHTARI)!)).toEqual({ hesap: "t1:h1", belirtec: "ExponentPushToken[A]", zaman: 1_000_000 });
  });

  it("⭐ izin verilmiş → sessiz kaydeder; aynı belirteç + hesap 24 saat içinde ağa gitmez, sonra yeniden kaydeder", async () => {
    const store = memoryStore();
    const ilk = deps("VERILDI", { store });
    await expect(autoRegister("t1:h1", ilk.d)).resolves.toBe("KAYITLI");
    expect(store.m.has(IZIN_SORULDU_ANAHTARI)).toBe(false);
    const ayni = deps("VERILDI", { store, now: 1_000_000 + 60_000 });
    await expect(autoRegister("t1:h1", ayni.d)).resolves.toBe("DEGISMEDI");
    expect(ayni.network).toEqual([]);
    const yeniBelirtec = deps("VERILDI", { store, token: "ExponentPushToken[B]", now: 1_000_000 + 60_000 });
    await expect(autoRegister("t1:h1", yeniBelirtec.d)).resolves.toBe("KAYITLI");
    const baskaHesap = deps("VERILDI", { store, token: "ExponentPushToken[B]", now: 1_000_000 + 60_000 });
    await expect(autoRegister("t1:h2", baskaHesap.d)).resolves.toBe("KAYITLI");
    const gunSonra = deps("VERILDI", { store, token: "ExponentPushToken[B]", now: 1_000_000 + 60_000 + YENIDEN_KAYIT_MS });
    await expect(autoRegister("t1:h2", gunSonra.d)).resolves.toBe("KAYITLI");
    expect(gunSonra.network).toEqual(["ExponentPushToken[B]"]);
  });

  it("⭐ izin reddedilmiş → hiçbir şey (sormaz, kaydetmez)", async () => {
    const x = deps("REDDEDILDI");
    await expect(autoRegister("t1:h1", x.d)).resolves.toBe("SORULMAZ");
    expect(x.register).not.toHaveBeenCalled();
    expect(x.store.m.size).toBe(0);
  });

  it("⭐ bir kez sorulmuş ve hâlâ verilmemiş (Android yeniden sorulabilir ret) → bir daha sorulmaz", async () => {
    const store = memoryStore();
    await store.set(IZIN_SORULDU_ANAHTARI, "1");
    const x = deps("SORULMADI", { store });
    await expect(autoRegister("t1:h1", x.d)).resolves.toBe("SORULMAZ");
    expect(x.register).not.toHaveBeenCalled();
  });

  it("web, kapalı derleme kapısı ve desteklenmeyen ortam → hiçbir şey", async () => {
    for (const g of [{ os: "web" }, { nativePush: false }]) {
      const x = deps("VERILDI", g);
      await expect(autoRegister("t1:h1", x.d)).resolves.toBe("ATLANDI");
      expect(x.permission).not.toHaveBeenCalled();
    }
    const y = deps("DESTEKLENMIYOR");
    await expect(autoRegister("t1:h1", y.d)).resolves.toBe("SORULMAZ");
    expect(y.register).not.toHaveBeenCalled();
  });

  it("hata yutulur (uygulamayı bozmaz)", async () => {
    const x = deps("VERILDI");
    x.register.mockRejectedValueOnce(new Error("ağ yok"));
    await expect(autoRegister("t1:h1", x.d)).resolves.toBe("HATA");
  });

  it("gerçek native kayıt: `skip` doğruysa belirteç alınır ama buluta istek atılmaz", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "ios");
    try {
      const api = { deviceRegister: jest.fn(async () => ({ id: "d9" })) } as unknown as import("../src/api/endpoints").Api;
      mockToken = "ExponentPushToken[C]";
      await expect(registerNative(api, (b) => b === "ExponentPushToken[C]")).resolves.toEqual({ kind: "DEGISMEDI", belirtec: "ExponentPushToken[C]" });
      expect(api.deviceRegister).not.toHaveBeenCalled();
      await expect(registerNative(api, () => false)).resolves.toEqual({ kind: "KAYITLI", deviceId: "d9", belirtec: "ExponentPushToken[C]" });
      expect(api.deviceRegister).toHaveBeenCalledTimes(1);
    } finally {
      restore.restore();
    }
  });
});

describe("uygulama simgesi rozeti", () => {
  beforeEach(() => mockSetBadge.mockClear());

  it("⭐ okunmamış sayısı değişince simgeye yazılır; okununca 0; bilinmeyen (çıkış) 0", async () => {
    okunmamisAyarla(3, { listeyiTazele: false });
    okunduSonucu({ guncellenen: 1, okunmamis: 2 });
    okunduSonucu({ guncellenen: 2, okunmamis: 0 });
    okunmamisAyarla(5, { listeyiTazele: false });
    okunmamisAyarla(null, { listeyiTazele: false });
    await Promise.resolve();
    expect(mockSetBadge.mock.calls.map((c) => c[0])).toEqual([3, 2, 0, 5, 0]);
  });

  it("aynı sayı yeniden yazılmaz", () => {
    okunmamisAyarla(4, { listeyiTazele: false });
    okunmamisAyarla(4, { listeyiTazele: false });
    expect(mockSetBadge).toHaveBeenCalledTimes(1);
  });

  it("web'de ve kapalı derleme kapısında native rozete dokunulmaz; hata yutulur", async () => {
    writeIconBadge(7, { os: "web" });
    writeIconBadge(7, { nativePush: false });
    expect(mockSetBadge).not.toHaveBeenCalled();
    mockSetBadge.mockRejectedValueOnce(new Error("yok"));
    expect(() => writeIconBadge(1, { os: "ios", nativePush: true })).not.toThrow();
    await Promise.resolve();
  });

  it("ön planda gelen bildirim de rozeti yazar (shouldSetBadge)", async () => {
    require("../src/push/taps-native");
    const h = mockHandler.mock.calls[0]![0] as { handleNotification: () => Promise<{ shouldSetBadge: boolean }> };
    await expect(h.handleNotification()).resolves.toEqual(expect.objectContaining({ shouldSetBadge: true }));
  });
});
