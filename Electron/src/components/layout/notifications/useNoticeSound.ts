// Yeni baloncuk sesi: bilgisayar başına aç/kapa (Bu Bilgisayar → Bildirim Sesi) + art arda çalma kısıtı.
import { useCallback, useRef } from "react";
import { useMachineConfig } from "@/hooks/useMachineConfig";
import type { MachineConfig } from "@/lib/machine-config";
import { playNoticeSound } from "./notice-sound";

/** İki ses arasındaki en kısa aralık; içinde gelen yeni bildirim sessiz kalır (baloncuk yine çıkar). */
export const NOTICE_SOUND_MIN_GAP_MS = 3_000;

/** Ayar yoksa AÇIK (kullanıcı kararı 2026-12-04); yalnız açıkça `false` kapatır. */
export function noticeSoundEnabled(config: MachineConfig): boolean {
  return config.notifications?.sound !== false;
}

/** Son çalıştan bu yana yeterli süre geçti mi (ilk çalış hep serbest). */
export function soundGapOk(lastAt: number | null, now: number): boolean {
  return lastAt === null || now - lastAt >= NOTICE_SOUND_MIN_GAP_MS;
}

/**
 * Baloncuk yığınına yeni gelenler eklendiğinde BİR kez çağrılır (aynı yoklamadaki çok bildirim = tek ses).
 * İlk yükleme zaten baloncuk açmadığından (`pickFreshDeliveries`) ses de çalmaz.
 */
export function useNoticeSound(): () => void {
  const { config } = useMachineConfig();
  const enabledRef = useRef(true);
  enabledRef.current = noticeSoundEnabled(config);
  const lastAt = useRef<number | null>(null);

  return useCallback(() => {
    if (!enabledRef.current) return;
    const now = Date.now();
    if (!soundGapOk(lastAt.current, now)) return;
    lastAt.current = now;
    playNoticeSound();
  }, []);
}
