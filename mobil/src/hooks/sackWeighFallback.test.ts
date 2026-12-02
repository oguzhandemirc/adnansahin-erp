// BEKÇİ — kantar bağlı değilse elle kg (2026-12-02). Negatif sonda: `weighFailureRoute`
// `invalid`de de `manual` döndü → "⭐ bağlı kantarın geçersiz okuması" kırmızı; yetkisize
// `manual` döndü → "⭐ elle yol yoksa" kırmızı.
import { SCALE_OFFLINE_NOTE, canEnterManualWeight, weighFailureRoute } from './sackWeighFallback';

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
