// BEKÇİ — "Tüm Çuvallar" seçim + toplu işlemler (masaüstü `SacksListView` `enableSelection` +
// `SackBulkActions` + `AssignPackingGroupDialog` tek-cari engeli).
// Negatif sonda koşuldu: `isSelectableRow` sevkiyattaki satırı da seçilebilir saydı → "⭐ yalnız
// depodaki" kırmızı; `assignBlock` müşterisiz kontrolünü düşürdü → "⭐ müşterisiz" kırmızı.
import { assignBlock } from './lotManage';
import { lotShipPlan } from './lotShip';
import { isSelectableRow, searchBarKeys, toKurSacks } from './sackSearch';

const row = (over: Partial<{ id: string; customer: { id: string; name: string } | null; shipment: { id: string; shipmentNo: string } | null; rollCount: number; swatchCount: number }> = {}) => ({
  id: 's1',
  sackNo: 'CV-1',
  weightKg: 12.5 as number | null,
  customer: { id: 'm1', name: 'Metro' } as { id: string; name: string } | null,
  packingGroup: null,
  shipment: null as { id: string; shipmentNo: string } | null,
  rollCount: 2,
  swatchCount: 0,
  totalQty: 80,
  ...over,
});

describe('seçilebilirlik', () => {
  it('⭐ yalnız depodaki (sevkiyata atanmamış) çuval seçilir', () => {
    expect(isSelectableRow(row())).toBe(true);
    expect(isSelectableRow(row({ shipment: { id: 'sh', shipmentNo: 'SVK-1' } }))).toBe(false);
  });
});

describe('alt menü tuşları (≤ 5)', () => {
  it('seçim yok → Okut · Filtre · Sırala', () => {
    expect(searchBarKeys({ selecting: false, lotMode: true })).toEqual(['okut', 'filtre', 'sirala']);
  });
  it('seçim var, sevk partisi modu → Okut · Partiye Al · İşlemler · Sevk Et', () => {
    expect(searchBarKeys({ selecting: true, lotMode: true })).toEqual(['okut', 'partiye-al', 'islemler', 'sevk']);
  });
  it('parti modu kapalı → Partiye Al yok (masaüstü bayrak kapalıyken çizmez)', () => {
    expect(searchBarKeys({ selecting: true, lotMode: false })).toEqual(['okut', 'islemler', 'sevk']);
  });
  it('hiçbir durumda 5 tuşu aşmaz', () => {
    for (const selecting of [true, false]) for (const lotMode of [true, false]) expect(searchBarKeys({ selecting, lotMode }).length).toBeLessThanOrEqual(5);
  });
});

describe('Partiye Al engeli — masaüstü metni aynen', () => {
  it('tek cari → engel yok', () => {
    expect(assignBlock([row(), row({ id: 's2' })])).toEqual({ customerId: 'm1', block: null });
  });
  it('⭐ müşterisiz çuval var → "Seçimde müşterisiz çuval var — grup cariye özeldir."', () => {
    expect(assignBlock([row(), row({ id: 's2', customer: null })]).block).toBe('Seçimde müşterisiz çuval var — grup cariye özeldir.');
  });
  it('çok cari → "Seçimde birden çok cari var — grup cariye özeldir, tek cari seçin."', () => {
    expect(assignBlock([row(), row({ id: 's2', customer: { id: 'm2', name: 'X' } })])).toEqual({
      customerId: null,
      block: 'Seçimde birden çok cari var — grup cariye özeldir, tek cari seçin.',
    });
  });
});

describe('Sevk Et kümesi (lotShipPlan ortak)', () => {
  it('seçimin yalnız dolu çuvalları gider; boşlar ipucunda', () => {
    const rows = [row(), row({ id: 's2', rollCount: 0 })];
    const plan = lotShipPlan(rows, new Set(['s1', 's2']));
    expect(plan).toMatchObject({ mode: 'selected', label: 'Sevk Et (1)', sackIds: ['s1'], hint: '1 boş çuval sevke girmez.' });
  });
});

describe('toKurSacks — Sevkiyat Kur anlık görüntüsü', () => {
  it('not = önizleme, şube kodu düşer, cari korunur', () => {
    const r = { ...row(), notePreview: 'kapıdan', branch: { id: 'b1', code: 'M', name: 'Merkez' } };
    expect(toKurSacks([r])).toEqual([
      { id: 's1', sackNo: 'CV-1', weightKg: 12.5, notes: 'kapıdan', branch: { id: 'b1', name: 'Merkez' }, customer: { id: 'm1', name: 'Metro' } },
    ]);
  });
  it('müşterisiz satır customer null taşır (Sevkiyat Kur seçici açar)', () => {
    expect(toKurSacks([row({ customer: null })])[0]).toMatchObject({ customer: null, notes: null, branch: null });
  });
});
