// BEKÇİ — Sevkiyat Kur önizleme adımı ve sunucu yanıtı. Negatif sonda: `shipmentErrorText`
// masaüstü kutu cümlesini bıraktı → "⭐ kapsama reddi" kırmızı.
import { orderAllocLines, previewNotes, previewSackRows, previewSummaryText, previewTotals, sackContentLines, shipmentErrorText } from './sevkOnizleme';

describe('shipmentErrorText — sunucu reddi Türkçe ve uygulanabilir', () => {
  it('⭐ kapsama reddi (block) masaüstü kutusunu değil tablet çaresini söyler', () => {
    const t = shipmentErrorText(
      "Seçili siparişlere yazılamayan ~120 m mal var (fazla ya da spec'i tutmayan). Bu metraj sipariş defterine İŞLENMEZ; sipariş \"Açık\" kalır. Devam etmek için 'Siparişsiz/fazla mal' kutusunu işaretleyin.",
    );
    expect(t).not.toContain('kutusunu');
    expect(t).toContain('~120 m');
    expect(t).toContain('işaretini kaldırırsanız');
  });
  it('diğer nedenler aynen; boş mesaj genel metne düşer', () => {
    expect(shipmentErrorText('Çuval başka sevkiyatta')).toBe('Çuval başka sevkiyatta');
    expect(shipmentErrorText('  ')).toBe('Sevkiyat kurulamadı.');
  });
});

// Ölçek: bir sevkte yüzlerce çuval (zayıf el terminali). Negatif sonda: `previewTotals` sunucu
// metresi yerine istemci toplamını aldı → "⭐ metre sunucudan" kırmızı.
describe('önizleme modeli — 300 çuval', () => {
  const raw = Array.from({ length: 300 }, (_, i) => ({
    id: `s${i}`,
    sackNo: `CV${String(300 - i).padStart(4, '0')}`,
    weightKg: i % 2 === 0 ? '12.5' : null,
    rollCount: 4,
    totalMeters: 100.25,
  }));

  it('satırlar savunmalı okunur ve çuval no sırasıyla dizilir', () => {
    const rows = previewSackRows([...raw, null, { sackNo: 'kimliksiz' }]);
    expect(rows).toHaveLength(300);
    expect(rows[0]).toEqual({ id: 's299', sackNo: 'CV0001', rollCount: 4, meters: 100.25, weightKg: null });
    expect(rows[299].sackNo).toBe('CV0300');
    expect(rows[1].weightKg).toBe(12.5);
  });

  it('⭐ toplam tek geçişte: çuval + metre sunucudan, top + kg satırlardan', () => {
    const rows = previewSackRows(raw);
    const t = previewTotals(rows, { sackCount: 300, totalMeters: 30075.4 });
    expect(t).toEqual({ sackCount: 300, rollCount: 1200, meters: 30075.4, kg: 1875 });
    expect(previewSummaryText(t)).toBe('300 çuval · 1200 top · 30.075,4 m · 1.875 kg');
  });

  it('sunucu toplamı yoksa satırlar; hiç tartı yoksa kg yazılmaz', () => {
    const t = previewTotals(previewSackRows([{ id: 'a', sackNo: 'CV1', rollCount: 2, totalMeters: '50.5', weightKg: null }]));
    expect(t).toEqual({ sackCount: 1, rollCount: 2, meters: 50.5, kg: null });
    expect(previewSummaryText(t)).toBe('1 çuval · 2 top · 50,5 m');
  });
});

describe('önizleme uyarıları — tek blok, kısa', () => {
  const base = { serverWarnings: [] as string[], hasOrders: false, unweighed: null, noted: [], mismatch: null };

  it('⭐ sipariş seçilmediyse sunucunun "sipariş seçilmedi" uyarısı gösterilmez (orderless beyan ediliyor)', () => {
    const r = previewNotes({ ...base, serverWarnings: ['Sipariş seçilmedi — mal hiçbir siparişten düşülmeden sevk edilecek.', 'Sahiplik uyuşmuyor'] });
    expect(r.notes.map((n) => n.text)).toEqual(['Sahiplik uyuşmuyor']);
  });
  it('sipariş seçiliyken sunucu uyarıları aynen; mükerrer kırmızı', () => {
    const r = previewNotes({ ...base, hasOrders: true, serverWarnings: ['SP1 · Keten: ~20 m bekliyor (mükerrer sevk olabilir).', 'Seçili siparişlere yazılamayan ~5 m'] });
    expect(r.notes.map((n) => n.tone)).toEqual(['danger', 'warning']);
  });
  it('tartısız en üstte; sınır aşılırsa kalan sayılır', () => {
    const noted = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, sackNo: `CV${i}`, notes: 'dikkat' }));
    const r = previewNotes({ ...base, unweighed: '2 çuval tartılmadı', noted });
    expect(r.notes[0]).toEqual({ key: 'unweighed', tone: 'danger', text: '2 çuval tartılmadı' });
    expect(r.notes).toHaveLength(6);
    expect(r.more).toBe(3);
  });
});

describe('sipariş tahsisi ve çuval içeriği', () => {
  it('tahsis satırı: sipariş · kumaş · renk, yazılan / ihtiyaç', () => {
    const [l] = orderAllocLines([{ lineId: 'l1', orderNumber: 'SP7', item: 'Keten', color: 'Ekru', need: 249, allocated: 120.5 }]);
    expect(l).toEqual({ key: 'l1', head: 'SP7 · Keten · Ekru', qty: '120,5 / 249 m', full: false });
  });
  it('içerik satırı: Decimal metin metreyi sayıya çevirir, barkodsuz top "—"', () => {
    const [r] = sackContentLines([{ id: 'r1', barcode: null, currentQty: '108.0', item: { name: 'Saten' }, color: null }]);
    expect(r).toEqual({ key: 'r1', title: 'Saten', meters: '108 m', barcode: '—' });
  });
});
