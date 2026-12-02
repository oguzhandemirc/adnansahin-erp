// BEKÇİ — kantar bağlı değilse elle kg (2026-12-02). Negatif sonda: `weighFailureRoute`
// `invalid`de de `manual` döndü → "⭐ bağlı kantarın geçersiz okuması" kırmızı; yetkisize
// `manual` döndü → "⭐ elle yol yoksa" kırmızı.
import { SCALE_CONNECT_TIMEOUT_MS, SCALE_OFFLINE_NOTE, canEnterManualWeight, raceConnect, weighFailureRoute } from './sackWeighFallback';

// Kantar bağlanma süresi sınırlı (2026-12-02 emülatör: eşleşme sözü dakikalarca asılıydı).
// Negatif sonda: `raceConnect` süreyi yok saysa "zaman aşımı" testi asılı kalır/kırmızı.
describe('raceConnect', () => {
  const never = () => new Promise<never>(() => undefined);
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('üst sınır makul (≤ 8 sn) ve tek yerde', () => {
    expect(SCALE_CONNECT_TIMEOUT_MS).toBeLessThanOrEqual(8000);
    expect(SCALE_CONNECT_TIMEOUT_MS).toBeGreaterThan(1000);
  });
  it('iş süresinde biterse değeri döner', async () => {
    await expect(raceConnect(Promise.resolve(7), 1000, never())).resolves.toEqual({ done: true, value: 7 });
  });
  it('⭐ asılı söz → süre dolunca zaman aşımı', async () => {
    const p = raceConnect(never(), 8000, never());
    jest.advanceTimersByTime(8000);
    await expect(p).resolves.toEqual({ done: false, reason: 'timeout' });
  });
  it('elle bırakma süreyi beklemez', async () => {
    let abort: () => void = () => undefined;
    const p = raceConnect(never(), 8000, new Promise<void>((r) => (abort = r)));
    abort();
    await expect(p).resolves.toEqual({ done: false, reason: 'aborted' });
  });
  it('⭐ zaman aşımından SONRA gelen ret/sonuç yok sayılır (yakalanmamış ret yok)', async () => {
    let reject: (e: Error) => void = () => undefined;
    const late = new Promise<number>((_, rj) => (reject = rj));
    const p = raceConnect(late, 100, never());
    jest.advanceTimersByTime(100);
    await expect(p).resolves.toEqual({ done: false, reason: 'timeout' });
    reject(new Error('geç ret'));
    await Promise.resolve();
    await expect(p).resolves.toEqual({ done: false, reason: 'timeout' });
  });
});

describe('weighFailureRoute', () => {
  it('kantara ulaşılamadı + elle yol var → elle giriş', () => {
    expect(weighFailureRoute('unavailable', true)).toBe('manual');
  });
  it('⭐ bağlı kantarın geçersiz okuması → bildirim (fail-closed)', () => {
    expect(weighFailureRoute('invalid', true)).toBe('toast');
  });
  it('⭐ elle yol yoksa (yetkisiz) → bildirim', () => {
    expect(weighFailureRoute('unavailable', false)).toBe('toast');
    expect(weighFailureRoute('invalid', false)).toBe('toast');
  });
  it('not metni kısa ve Türkçe', () => {
    expect(SCALE_OFFLINE_NOTE).toBe("Kantar bağlı değil — kg'yi elle yaz");
  });
});

describe('canEnterManualWeight', () => {
  it('kısıt kapalı → herkes; açık → yalnız shipping:write', () => {
    expect(canEnterManualWeight(false, false)).toBe(true);
    expect(canEnterManualWeight(true, true)).toBe(true);
    expect(canEnterManualWeight(true, false)).toBe(false);
  });
});
