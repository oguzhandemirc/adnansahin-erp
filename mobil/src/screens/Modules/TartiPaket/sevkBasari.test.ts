// BEKÇİ — sevk başarı sayfası. Negatif sonda: `autoCloseMs` uyarı varken de süre döndürdü →
// "⭐ uyarı okunmadan kapanmaz" kırmızı.
import { SUCCESS_ANIM, SUCCESS_AUTO_CLOSE_MS, autoCloseMs, successView, type ShipmentSuccess } from './sevkBasari';

const ok: ShipmentSuccess = {
  id: 'sh1',
  shipmentNo: 'SVK0212260003',
  dispatched: true,
  warnings: [],
  totals: { sackCount: 1, rollCount: 4, meters: 432, kg: 51.5 },
};

describe('successView', () => {
  it('sevk edildi: numara + tek satır özet (kg yok)', () => {
    expect(successView(ok)).toEqual({ title: 'Sevk edildi', number: 'SVK0212260003', summary: '1 çuval · 4 top · 432 m' });
  });
  it('onay açık → PLANNED kaldığını söyler; ondalık metre Türkçe', () => {
    const v = successView({ ...ok, dispatched: false, totals: { ...ok.totals, meters: 1234.5 } });
    expect(v.title).toBe('Sevkiyat kuruldu — onay bekliyor');
    expect(v.summary).toBe('1 çuval · 4 top · 1.234,5 m');
  });
});

describe('autoCloseMs', () => {
  it('uyarısız ve irsaliye istenmediyse ~4 sn sonra kapanır', () => {
    expect(autoCloseMs({ warningCount: 0, printTouched: false })).toBe(SUCCESS_AUTO_CLOSE_MS);
    expect(SUCCESS_AUTO_CLOSE_MS).toBe(4000);
  });
  it('⭐ uyarı okunmadan kapanmaz; irsaliyeye basıldıysa kapanmaz', () => {
    expect(autoCloseMs({ warningCount: 1, printTouched: false })).toBeNull();
    expect(autoCloseMs({ warningCount: 0, printTouched: true })).toBeNull();
  });
  it('canlandırma toplamı ~900 ms (zayıf cihaz)', () => {
    const end = Math.max(SUCCESS_ANIM.circleMs, SUCCESS_ANIM.checkDelayMs + SUCCESS_ANIM.checkMs, SUCCESS_ANIM.textDelayMs + SUCCESS_ANIM.textMs);
    expect(end).toBeGreaterThanOrEqual(700);
    expect(end).toBeLessThanOrEqual(1000);
  });
});
