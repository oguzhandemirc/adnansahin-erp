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

/**
 * Kantara BAĞLANMA (eşleştirme + bağlantı denemesi) için toplam üst sınır — TEK YER.
 * Native eşleşme/bağlantı sözü Bluetooth kapalı ya da kantar menzil dışıyken dakikalarca
 * asılı kalabiliyordu (2026-12-02 emülatör); süre dolunca "ulaşılamadı" sayılır.
 */
export const SCALE_CONNECT_TIMEOUT_MS = 8000;

export type ConnectOutcome<T> = { done: true; value: T } | { done: false; reason: 'timeout' | 'aborted' };

/**
 * Bağlanma işini süre ve elle bırakma (operatör ikona yeniden bastı) ile yarıştırır. Kazanan
 * zaman aşımı/bırakma ise asılı native söz SONRADAN çözülse ya da reddedilse de sonucu hiçbir
 * yere akmaz (Promise.race reddi de yutar — yakalanmamış ret yok).
 */
export function raceConnect<T>(work: Promise<T>, ms: number, abort: Promise<void>): Promise<ConnectOutcome<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ConnectOutcome<T>>((resolve) => {
    timer = setTimeout(() => resolve({ done: false, reason: 'timeout' }), ms);
  });
  const aborted = abort.then((): ConnectOutcome<T> => ({ done: false, reason: 'aborted' }));
  const settled = work.then((value): ConnectOutcome<T> => ({ done: true, value }));
  return Promise.race([settled, timeout, aborted]).finally(() => clearTimeout(timer));
}

/** Elle kg yetkisi: kısıt kapalıysa herkes, açıksa yalnız `shipping:write` (sunucu otoritedir). */
export function canEnterManualWeight(restricted: boolean, hasShippingWrite: boolean): boolean {
  return !restricted || hasShippingWrite;
}
