// BEKÇİ — sevkiyat detayında "Araca yüklenen çuval adedi" (masaüstü `ManualSackCountEditor` ikizi).
// Negatif sonda: bayrak kapalıyken 'readonly' döndü → "⭐ bayrak kapalı" kırmızı;
// geçersiz değer dirty sayıldı → "⭐ geçersiz" kırmızı.
import {
  MANUAL_SACK_COUNT_WRITE_PERMISSIONS,
  manualSackCountDraft,
  manualSackCountMode,
  manualSackCountSavedText,
  manualSackCountSummary,
} from './manualSackCount';

const hasOnly = (...codes: string[]) => (c: string) => codes.includes(c);

describe('görünürlük ve yetki', () => {
  it('⭐ bayrak kapalıyken hiç çizilmez (yetki ne olursa olsun)', () => {
    expect(manualSackCountMode({ flagEnabled: false, has: () => true })).toBe('hidden');
  });
  it('sunucunun WRITE kümesinden herhangi biri düzenler', () => {
    for (const p of MANUAL_SACK_COUNT_WRITE_PERMISSIONS) {
      expect(manualSackCountMode({ flagEnabled: true, has: hasOnly(p) })).toBe('editable');
    }
  });
  it('yazma yetkisi yoksa salt-okunur görür', () => {
    expect(manualSackCountMode({ flagEnabled: true, has: hasOnly('shipping:read') })).toBe('readonly');
  });
  it('küme sunucu kapısıyla aynı (shipping.routes.ts WRITE)', () => {
    expect([...MANUAL_SACK_COUNT_WRITE_PERMISSIONS]).toEqual(['shipping:write', 'mobile:tarti-paket', 'mobile:sevkiyat']);
  });
});

describe('taslak', () => {
  it('kayıtlıdan farklı geçerli sayı → kaydet açık', () => {
    expect(manualSackCountDraft('10', 1)).toEqual({ value: 10, invalid: false, dirty: true });
  });
  it('kayıtlıyla aynı → kaydet kapalı', () => {
    expect(manualSackCountDraft('10', 10).dirty).toBe(false);
    expect(manualSackCountDraft('', null).dirty).toBe(false);
  });
  it('boşaltmak beyanı kaldırır (null gönderilir)', () => {
    expect(manualSackCountDraft('  ', 4)).toEqual({ value: null, invalid: false, dirty: true });
  });
  it('⭐ geçersiz (0, 10000) yazılmaz', () => {
    expect(manualSackCountDraft('0', null)).toEqual({ value: null, invalid: true, dirty: false });
    expect(manualSackCountDraft('10000', null).dirty).toBe(false);
  });
});

describe('metinler', () => {
  it('özet satırı', () => {
    expect(manualSackCountSummary(null, 1)).toBe('Beyan yok · sistemde 1 kayıt');
    expect(manualSackCountSummary(10, 1)).toBe('10 çuval beyan edildi · sistemde 1 kayıt');
  });
  it('kayıt sonrası (masaüstü metni)', () => {
    expect(manualSackCountSavedText(null)).toBe('Çuval adedi beyanı kaldırıldı.');
    expect(manualSackCountSavedText(3)).toBe('Çuval adedi kaydedildi.');
  });
});
