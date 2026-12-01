// BEKÇİ — müşterisiz çuval çalışma alanı (Paketleme `/pool/sacks` cari UUID'i ister; tek çuval
// `/sacks/:id/contents`). Yazma tuşları yalnız depodaki + müşterisiz çuvalda; Decimal metni sayıya.
// Negatif sonda koşuldu: `customerlessState` sevkiyat kontrolünü atladı → "⭐ sevkiyattaki" kırmızı;
// `toNum` metni sayıya çevirmedi (typeof number değilse null) → "⭐ Decimal metin" kırmızı.
import { customerlessBarKeys, customerlessListKeys, customerlessState, detailRolls, detailSummary, toNum } from './musterisizCuval';

const detail = {
  weightKg: '65.60' as number | string | null,
  customer: null as { id: string; name: string } | null,
  shipment: null as { id: string; shipmentNo: string; status: 'PLANNED' } | null,
  rolls: [
    { id: 'r1', barcode: 'T1', currentQty: '40.50', width: '330.0', qualityGrade: 'A1', item: { id: 'i1', name: 'KREP' }, color: { id: 'c1', name: 'BEYAZ', hex: null } },
    { id: 'r2', barcode: null, currentQty: 20, width: null, qualityGrade: null, item: { id: 'i1', name: 'KREP' }, color: null },
  ],
  swatches: [] as { id: string; barcode: string | null; item: { id: string; name: string }; color: { id: string; name: string } | null }[],
};

describe('toNum — Prisma Decimal', () => {
  it('⭐ Decimal metin sayıya çevrilir; boş/geçersiz null', () => {
    expect(toNum('40.50')).toBe(40.5);
    expect(toNum(12)).toBe(12);
    expect(toNum(null)).toBeNull();
    expect(toNum('abc')).toBeNull();
  });
});

describe('içerik', () => {
  it('top satırı ortak biçime dönüşür (kalite ayrı)', () => {
    expect(detailRolls(detail)[0]).toEqual({
      id: 'r1', barcode: 'T1', width: 330, currentQty: 40.5, item: { code: '', name: 'KREP' }, color: { code: '', name: 'BEYAZ', hex: null }, qualityGrade: 'A1',
    });
  });
  it('özet: top · metraj · kg', () => {
    expect(detailSummary(detail)).toBe('2 top · 60,5 m · 65,6 kg');
    expect(detailSummary({ ...detail, weightKg: null, rolls: [] })).toBe('0 top · 0 m · tartılmadı');
  });
});

describe('durum ve tuşlar', () => {
  it('depoda + müşterisiz → okut · tart · etiket · cari ata', () => {
    const s = customerlessState(detail);
    expect(s).toEqual({ kind: 'open' });
    expect(customerlessBarKeys(s)).toEqual(['okut', 'tart', 'etiket', 'cari']);
  });
  it('cari atanmış → Paketleme\'ye geçiş, yazma tuşu yok', () => {
    const s = customerlessState({ ...detail, customer: { id: 'm1', name: 'Metro' } });
    expect(s).toEqual({ kind: 'customer', customerId: 'm1', customerName: 'Metro' });
    expect(customerlessBarKeys(s)).toEqual(['paketleme', 'etiket']);
  });
  it('⭐ sevkiyattaki çuval → salt okunur (cari olsa da)', () => {
    const s = customerlessState({ ...detail, customer: { id: 'm1', name: 'Metro' }, shipment: { id: 'sh1', shipmentNo: 'SVK-1', status: 'PLANNED' } });
    expect(s).toEqual({ kind: 'shipped', shipmentId: 'sh1', shipmentNo: 'SVK-1' });
    expect(customerlessBarKeys(s)).not.toContain('okut');
  });
  it('müşterisiz liste: seçim yokken Yeni Çuval ikinci sırada, ≤ 5 tuş', () => {
    expect(customerlessListKeys(false, ['okut', 'filtre', 'sirala'])).toEqual(['okut', 'yeni-cuval', 'filtre', 'sirala']);
    expect(customerlessListKeys(true, ['okut', 'partiye-al', 'islemler', 'sevk'])).toEqual(['okut', 'partiye-al', 'islemler', 'sevk']);
  });
});
