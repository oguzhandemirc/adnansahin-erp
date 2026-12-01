// =============================================================================
// Sevkiyat DETAYINDA "Araca yüklenen çuval adedi" (saf; `manualSackCount.test.ts`).
// Masaüstü emsali: `Electron/src/pages/Operations/Shipments/ManualSackCountEditor.tsx`.
//  - Bayrak (`shipmentManualSackCountEnabled`) KAPALIYKEN hiç çizilmez (sunucu da reddeder).
//  - Durum kilidi YOK: annotation katmanıdır (irsaliye açıklaması gibi) — sevk edildikten
//    sonra da düzenlenir, sürüm doğurmaz, belge basılırken canlı çözülür.
//  - Yazma yetkisi sunucunun `WRITE` kümesi: `shipping:write` | `mobile:tarti-paket` |
//    `mobile:sevkiyat`. Yetkisi olmayan beyanı GÖRÜR ama düzenleyemez (masaüstünde
//    Kaydet düğmesi `shipping:write` kapısında; tablet kullanıcısının mobil izinleri var).
// =============================================================================
import { parseManualSackCount } from '../TartiPaket/sevkKur';

/** Sunucu `POST /shipping/shipments/:id/manual-sack-count` kapısı (`shipping.routes.ts` WRITE) ile aynı küme. */
export const MANUAL_SACK_COUNT_WRITE_PERMISSIONS = ['shipping:write', 'mobile:tarti-paket', 'mobile:sevkiyat'] as const;

export type ManualSackCountMode = 'hidden' | 'readonly' | 'editable';

export function manualSackCountMode(input: { flagEnabled: boolean; has: (code: string) => boolean }): ManualSackCountMode {
  if (!input.flagEnabled) return 'hidden';
  return MANUAL_SACK_COUNT_WRITE_PERMISSIONS.some((p) => input.has(p)) ? 'editable' : 'readonly';
}

export interface ManualSackCountDraft {
  /** Gönderilecek değer (boş = beyanı kaldır → null). */
  value: number | null;
  invalid: boolean;
  /** Kaydet açılır mı: geçerli ve kayıtlıdan farklı. */
  dirty: boolean;
}

/** Metin kutusu → taslak. Geçersiz değer YAZILMAZ; kayıtlıyla aynıysa Kaydet kapalı. */
export function manualSackCountDraft(text: string, saved: number | null): ManualSackCountDraft {
  const p = parseManualSackCount(text);
  return { value: p.value, invalid: p.invalid, dirty: !p.invalid && p.value !== saved };
}

/** Salt-okunur satır / kayıt sonrası bilgi: "10 çuval beyan edildi · sistemde 1 kayıt". */
export function manualSackCountSummary(saved: number | null, systemCount: number): string {
  return saved == null
    ? `Beyan yok · sistemde ${systemCount} kayıt`
    : `${saved} çuval beyan edildi · sistemde ${systemCount} kayıt`;
}

/** Kayıt sonrası toast başlığı (masaüstü ile aynı metin). */
export function manualSackCountSavedText(value: number | null): string {
  return value == null ? 'Çuval adedi beyanı kaldırıldı.' : 'Çuval adedi kaydedildi.';
}
