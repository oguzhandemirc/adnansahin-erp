// Telefonu bildirim için KENDİLİĞİNDEN kaydet (2026-12-04; saha: 14 günde 613 bildirim "cihaz yok" diye atlandı).
// Oturum hazırken (açılış ve girişten hemen sonra) hesap başına bir kez koşar (`app/(app)/_layout.tsx`):
//   · izin SORULMAMIŞ → bir kez sistem izin penceresi (`registerThisDevice` içinde) → verilirse buluta kayıt;
//     "soruldu" yerelde işaretlenir — Android'de "yeniden sorulabilir" reddi de bir daha sorulmaz.
//   · izin VERİLMİŞ   → belirteç sessizce alınır ve kaydedilir; aynı belirteç + aynı hesap 24 saat içinde yeniden
//     gönderilmez (bulut ucu idempotenttir, pasife çekilmiş cihazı yeniden etkinleştirir; 24 saat bunun tavanı).
//   · izin REDDEDİLMİŞ / desteklenmiyor / web / native kapı kapalı → hiçbir şey (Profil'deki düğme yine çalışır).
// Her hata yutulur: kayıt uygulamayı asla bozmaz. Kayıt yolu tek: `registerThisDevice` (kopya yok).
import { useEffect } from "react";
import { Platform } from "react-native";
import type { Api } from "../api/endpoints";
import { plainStore, type KeyValue } from "../state/store";
import { readPermission, type PermissionState } from "./permission";
import { registerThisDevice, type RegisterOutcome, type SkipToken } from "./register";
import { NATIVE_PUSH_ETKIN } from "./support";

export const SON_KAYIT_ANAHTARI = "patron.bildirim.sonKayit";
export const IZIN_SORULDU_ANAHTARI = "patron.bildirim.izinSoruldu";
export const YENIDEN_KAYIT_MS = 24 * 60 * 60_000;

export type AutoRegisterResult = "ATLANDI" | "SORULMAZ" | "DEGISMEDI" | "KAYITLI" | "KAYITSIZ" | "HATA";

export interface AutoRegisterDeps {
  readonly os: string;
  readonly nativePush: boolean;
  permission(): Promise<PermissionState>;
  register(skip: SkipToken): Promise<RegisterOutcome>;
  readonly store: Pick<KeyValue, "get" | "set">;
  now(): number;
}

interface LastRegistration {
  hesap: string;
  belirtec: string;
  zaman: number;
}

function parseLast(raw: string | null): LastRegistration | null {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<LastRegistration>) : null;
    return v && typeof v.hesap === "string" && typeof v.belirtec === "string" && typeof v.zaman === "number" ? (v as LastRegistration) : null;
  } catch {
    return null;
  }
}

/** Saf akış (bağımlılıklar dışarıdan): `hesap` = oturum anahtarı (tesis:hesap). */
export async function autoRegister(hesap: string, d: AutoRegisterDeps): Promise<AutoRegisterResult> {
  if (d.os === "web" || !d.nativePush) return "ATLANDI";
  try {
    const state = await d.permission();
    if (state === "REDDEDILDI" || state === "DESTEKLENMIYOR") return "SORULMAZ";
    if (state === "SORULMADI") {
      if ((await d.store.get(IZIN_SORULDU_ANAHTARI)) === "1") return "SORULMAZ";
      await d.store.set(IZIN_SORULDU_ANAHTARI, "1");
    }
    const last = parseLast(await d.store.get(SON_KAYIT_ANAHTARI));
    const nowMs = d.now();
    const r = await d.register((belirtec) => last !== null && last.hesap === hesap && last.belirtec === belirtec && nowMs - last.zaman < YENIDEN_KAYIT_MS);
    if (r.kind === "DEGISMEDI") return "DEGISMEDI";
    if (r.kind !== "KAYITLI") return "KAYITSIZ";
    if (r.belirtec) await d.store.set(SON_KAYIT_ANAHTARI, JSON.stringify({ hesap, belirtec: r.belirtec, zaman: nowMs } satisfies LastRegistration));
    return "KAYITLI";
  } catch {
    return "HATA";
  }
}

/** Oturum hazırken hesap başına bir kez (anahtar değişince yeniden). */
export function useAutoRegister(api: Api, hesap: string | null): void {
  useEffect(() => {
    if (!hesap) return;
    void autoRegister(hesap, {
      os: Platform.OS,
      nativePush: NATIVE_PUSH_ETKIN,
      permission: () => readPermission(Platform.OS),
      register: (skip) => registerThisDevice(api, null, NATIVE_PUSH_ETKIN, skip),
      store: plainStore,
      now: () => Date.now(),
    });
  }, [api, hesap]);
}
