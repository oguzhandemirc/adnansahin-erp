// BEKÇİ — tablet Sevkiyat Kur müşteri seçici (masaüstü `CreateShipmentDialog` "Müşteri" alanı).
// Kilit çuvaldan: tek cari → kilitli (müşterisizler katılır), hiç cari yok → seçilir, çok cari →
// masaüstü metniyle ret; "Tüm Çuvallar"dan açılan ekran başarıda listeye (bir adım) döner.
// Negatif sonda koşuldu: `kurCustomerLock` çok caride ilk cariyi kilitledi → "⭐ çok cari" kırmızı;
// `returnTarget`in SackSearch dalı silindi → "⭐ Tüm Çuvallar" kırmızı.
import { CUSTOMER_CONFLICT_TEXT, createGate, kurCustomerLock, kurCustomerView, kurHeadline, poolToKurSacks, returnTarget } from './sevkKur';

const c = (id: string, name = id) => ({ customer: { id, name } });
const none = { customer: null };

describe('kurCustomerLock — müşteri çuvaldan kilitlenir', () => {
  it('tek cari → kilitli; müşterisiz çuval o cariye katılır', () => {
    expect(kurCustomerLock([c('m1', 'Metro'), none, c('m1', 'Metro')])).toEqual({ lockedId: 'm1', lockedName: 'Metro', conflict: false });
  });
  it('hiç cari yok → kilit yok, çakışma yok (operatör seçer)', () => {
    expect(kurCustomerLock([none, none])).toEqual({ lockedId: null, lockedName: null, conflict: false });
  });
  it('⭐ çok cari → çakışma, kilit YOK', () => {
    expect(kurCustomerLock([c('m1'), c('m2'), none])).toEqual({ lockedId: null, lockedName: null, conflict: true });
  });
});

// Negatif sonda koşuldu: çakışma dalı silindi (kilitli dala düştü) → "⭐ çakışma" kırmızı.
describe('kurCustomerView — müşteri kartı ve sipariş ipucu', () => {
  it('⭐ çakışma → "Farklı müşteriler", "kilitli" yazmaz, sipariş ipucu gizli', () => {
    const v = kurCustomerView({ conflict: true, pickable: false, customerName: null, customerId: null });
    expect(v).toEqual({ head: 'conflict', label: 'Farklı müşteriler', tag: 'tek müşteriye kurulur', orderHint: false });
  });
  it('kilitli tek cari → yalnız ad (teknik "kilitli" etiketi yok)', () => {
    expect(kurCustomerView({ conflict: false, pickable: false, customerName: 'Metro', customerId: 'm1' })).toEqual({ head: 'locked', label: 'Metro', tag: null, orderHint: false });
  });
  it('tek satır başlık: boş parçalar düşer', () => {
    expect(kurHeadline(['DECO HOME', null, 'Partisiz çuvallar'])).toBe('DECO HOME · Partisiz çuvallar');
    expect(kurHeadline(['', undefined])).toBe('');
  });
  it('seçilebilir, seçilmemiş → seçici + ipucu', () => {
    expect(kurCustomerView({ conflict: false, pickable: true, customerName: null, customerId: null })).toMatchObject({ head: 'pick', label: 'Hedef müşteri ara/seç…', orderHint: true });
  });
});

describe('createGate — müşteri koşulları', () => {
  const ok = { customerId: 'c1', sackCount: 2, branchConflict: false, destination: 'DOMESTIC' as const, destinationLoading: false, pending: false, created: false };
  it('çok cari → masaüstü metniyle kapalı (müşteri seçili olsa bile)', () => {
    expect(createGate({ ...ok, customerConflict: true })).toEqual({ enabled: false, reason: CUSTOMER_CONFLICT_TEXT });
  });
  it('seçilebilir ama seçilmemiş → "Hedef müşteriyi seçin."', () => {
    expect(createGate({ ...ok, customerId: null, customerPickable: true })).toEqual({ enabled: false, reason: 'Hedef müşteriyi seçin.' });
  });
  it('cari yolu (seçilemez) bugünkü metni korur', () => {
    expect(createGate({ ...ok, customerId: null }).reason).toContain('Müşteri yok');
  });
  it('seçilen müşteriyle açılır', () => {
    expect(createGate({ ...ok, customerPickable: true })).toEqual({ enabled: true, reason: null });
  });
  it('metin masaüstüyle aynı', () => {
    expect(CUSTOMER_CONFLICT_TEXT).toBe('Seçili çuvallar farklı müşterilere ait — bir sevkiyat tek müşteriye kurulur.');
  });
});

describe('poolToKurSacks — cari yolu', () => {
  it('havuz çuvalı rotanın carisini taşır', () => {
    const s = { id: 's1', sackNo: 'CV-1', weightKg: null, notes: 'n', branch: null };
    expect(poolToKurSacks([s], { id: 'm1', name: 'Metro' })).toEqual([{ ...s, customer: { id: 'm1', name: 'Metro' } }]);
  });
});

describe('returnTarget — dönüş', () => {
  it('⭐ Tüm Çuvallar → Sevkiyat Kur: listeye bir adım', () => {
    expect(returnTarget(['ModuleSelect', 'TartiPaket', 'SackSearch', 'SevkKur'])).toEqual({ kind: 'pop', count: 1 });
  });
  it('Tüm Çuvallar → Paketleme → Sevkiyat Kur: bugünkü iki adım', () => {
    expect(returnTarget(['ModuleSelect', 'TartiPaket', 'SackSearch', 'Paketleme', 'SevkKur'])).toEqual({ kind: 'pop', count: 2 });
  });
});
