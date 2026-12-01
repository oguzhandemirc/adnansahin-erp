// BEKÇİ — sevkiyat detayında irsaliye açıklaması (masaüstü `DispatchNoteEditor` ikizi).
// Yazma yetkisi sunucunun WRITE kümesi; yetkisiz kayıtlıyı görür, boşsa hiç çizilmez; boş metin = temizle.
// Negatif sonda koşuldu: `dispatchNoteMode` yetki kümesi yerine yalnız `shipping:write` sordu →
// "⭐ tablet izni" kırmızı; `dispatchNoteDraft` boşu "" gönderdi → "⭐ boş = null" kırmızı.
import { dispatchNoteDraft, dispatchNoteMode, dispatchNoteSavedText } from './dispatchNote';

const perms = (...codes: string[]) => (c: string) => codes.includes(c);

describe('dispatchNoteMode', () => {
  it('⭐ tablet izni (mobile:sevkiyat / mobile:tarti-paket) yazabilir — sunucu WRITE kümesi', () => {
    expect(dispatchNoteMode({ has: perms('mobile:sevkiyat'), saved: null })).toBe('editable');
    expect(dispatchNoteMode({ has: perms('mobile:tarti-paket'), saved: null })).toBe('editable');
    expect(dispatchNoteMode({ has: perms('shipping:write'), saved: 'x' })).toBe('editable');
  });
  it('yetkisiz: kayıtlı açıklama salt okunur; boşsa hiç çizilmez', () => {
    expect(dispatchNoteMode({ has: perms('shipping:read'), saved: 'Kapıda teslim' })).toBe('readonly');
    expect(dispatchNoteMode({ has: perms('shipping:read'), saved: '  ' })).toBe('hidden');
    expect(dispatchNoteMode({ has: perms(), saved: null })).toBe('hidden');
  });
});

describe('dispatchNoteDraft', () => {
  it('⭐ boş = null (açıklamayı temizler); kayıtlı doluysa dirty', () => {
    expect(dispatchNoteDraft('   ', 'eski')).toEqual({ value: null, dirty: true });
  });
  it('kırpılmış değer; kayıtlıyla aynıysa Kaydet kapalı', () => {
    expect(dispatchNoteDraft(' Kapıda teslim ', 'Kapıda teslim')).toEqual({ value: 'Kapıda teslim', dirty: false });
    expect(dispatchNoteDraft('', null)).toEqual({ value: null, dirty: false });
    expect(dispatchNoteDraft('Yeni', null)).toEqual({ value: 'Yeni', dirty: true });
  });
  it('toast metni', () => {
    expect(dispatchNoteSavedText(null)).toBe('İrsaliye açıklaması kaldırıldı.');
    expect(dispatchNoteSavedText('x')).toBe('İrsaliye açıklaması kaydedildi.');
  });
});
