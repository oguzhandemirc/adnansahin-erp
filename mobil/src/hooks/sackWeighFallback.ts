// =============================================================================
// Çuval tartısı — kantar okunamayınca NE olur (saf; `sackWeighFallback.test.ts`).
// 2026-12-02 kullanıcı kararı: kantar BAĞLI DEĞİLSE (yerde tanımlı cihaz yok / bu
// derlemede desteklenmiyor / eşleşemedi / bağlanamadı) hata bildirimi yerine doğrudan
// elle kg girişi açılır — yalnız elle kg yetkisi olana. Kantar BAĞLI ama değer geçersizse
// (okunamadı, ≤ 0) fail-closed bildirim kalır: bağlı kantarın yanlış okuması elle girişe
// kaçış değil, yeniden tartı ister.
// =============================================================================

/** `unavailable` = kantara ulaşılamadı; `invalid` = bağlandı ama geçerli değer gelmedi. */
export type ScaleFailureKind = 'unavailable' | 'invalid';

/** Elle kg penceresinin üstündeki not (kantara ulaşılamadığı için açıldığında). */
export const SCALE_OFFLINE_NOTE = "Kantar bağlı değil — kg'yi elle yaz";

/**
 * Okuma başarısız: `manual` = elle kg penceresini aç (bildirim YOK), `toast` = bugünkü hata
 * bildirimi. Elle giriş yalnız kantara ulaşılamadığında VE ekran elle yolu sunduğunda
 * (yetki: `canEnterManualWeight`) açılır.
 */
export function weighFailureRoute(kind: ScaleFailureKind, manualAvailable: boolean): 'manual' | 'toast' {
  return kind === 'unavailable' && manualAvailable ? 'manual' : 'toast';
}

/** Elle kg yetkisi: kısıt kapalıysa herkes, açıksa yalnız `shipping:write` (sunucu otoritedir). */
export function canEnterManualWeight(restricted: boolean, hasShippingWrite: boolean): boolean {
  return !restricted || hasShippingWrite;
}
