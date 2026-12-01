// BEKÇİ — tablet parti listesi arama/sıralama + özet kutuları (masaüstü `packingLotList` /
// `PackingLotSummaryCards` ikizi).
// Negatif sonda: `filterLots` kodu aramadı → "⭐ kodla bulunur" kırmızı; ad sıralaması
// sözlüksel oldu → "⭐ sayı-duyarlı" kırmızı.
import { filterLots, nextLotSort, sortLots, summaryBoxes, unweighedRowLot, unweighedRowMeta } from './lotList';

const L = (name: string, over: Partial<{ code: string; note: string | null; createdAt: string; sackCount: number }> = {}) => ({
  name,
  code: `PRT-2612-${name}`,
  note: null as string | null,
  createdAt: '2026-12-01T08:00:00Z',
  sackCount: 1,
  ...over,
});

describe('parti arama (istemcide)', () => {
  const rows = [L('P-1', { note: 'Cuma TIRI' }), L('P-2', { code: 'PRT-2612-0007' }), L('İzmir')];
  it('⭐ ad / not / kodla bulunur (Türkçe katlamalı)', () => {
    expect(filterLots(rows, 'tırı').map((r) => r.name)).toEqual(['P-1']);
    expect(filterLots(rows, '0007').map((r) => r.name)).toEqual(['P-2']);
    expect(filterLots(rows, 'izmir').map((r) => r.name)).toEqual(['İzmir']);
  });
  it('boş arama hepsini döndürür', () => {
    expect(filterLots(rows, '  ')).toHaveLength(3);
  });
});

describe('parti sıralaması', () => {
  const rows = [
    L('P-10', { createdAt: '2026-12-01T10:00:00Z', sackCount: 2 }),
    L('P-2', { createdAt: '2026-12-01T09:00:00Z', sackCount: 5 }),
    L('P-1', { createdAt: '2026-12-01T11:00:00Z', sackCount: 2 }),
  ];
  it('en yeni üstte', () => {
    expect(sortLots(rows, 'newest').map((r) => r.name)).toEqual(['P-1', 'P-10', 'P-2']);
  });
  it('⭐ ada göre sayı-duyarlı (P-2 < P-10)', () => {
    expect(sortLots(rows, 'name').map((r) => r.name)).toEqual(['P-1', 'P-2', 'P-10']);
  });
  it('çuval sayısı çoktan aza, eşitlikte en yeni', () => {
    expect(sortLots(rows, 'sackCount').map((r) => r.name)).toEqual(['P-2', 'P-1', 'P-10']);
  });
  it('tuş döngüsü', () => {
    expect(nextLotSort('newest')).toBe('name');
    expect(nextLotSort('name')).toBe('sackCount');
    expect(nextLotSort('sackCount')).toBe('newest');
  });
});

describe('özet kutuları', () => {
  const s = { ungrouped: { sackCount: 2, rollCount: 6, totalQty: 250.5, weightKg: 40 }, openLotCount: 3, unweighedSackCount: 4 };
  const lots = [
    { sackCount: 5, totalQty: 1000, weightKg: 300.2 },
    { sackCount: 0, totalQty: 0, weightKg: null },
  ];
  const orders = [{ lines: [{ openQty: 120.5 }, { openQty: 0 }] }, { lines: [{ openQty: 80 }] }] as never;
  it('dört kutunun metinleri', () => {
    const b = summaryBoxes(s, lots, orders);
    expect(b.map((x) => [x.title, x.value, x.hint])).toEqual([
      ['Açık parti', '3', '5 çuval partilerde · 1 boş'],
      ['Bekleyen mal', '1.250,5 m', '7 çuval · 340,2 kg'],
      ['Tartılmamış çuval', '4', 'dokun, listele'],
      ['Açık sipariş', '200,5 m', '2 sipariş · 2 satır'],
    ]);
  });
  it('⭐ yalnız tartısız çuval varken "Tartılmamış" dokunulur; sipariş dokunulmaz', () => {
    const b = summaryBoxes(s, lots, orders);
    expect(b.filter((x) => x.tappable).map((x) => x.key)).toEqual(['unweighed']);
    const none = summaryBoxes({ ...s, unweighedSackCount: 0 }, lots, orders);
    expect(none.find((x) => x.key === 'unweighed')).toMatchObject({ hint: 'hepsi tartılı', tappable: false });
  });
  it('veri yokken "…", tartı yoksa "kg yok", eski backend sayıyı göndermezse dokunulmaz', () => {
    expect(summaryBoxes(undefined, undefined, undefined).map((x) => x.value)).toEqual(['…', '…', '…', '…']);
    const noKg = summaryBoxes({ ...s, ungrouped: { ...s.ungrouped, weightKg: null } }, [lots[1]], []);
    expect(noKg[1].hint).toBe('2 çuval · kg yok');
    expect(noKg[3].hint).toBe('açık satır yok');
    expect(summaryBoxes({ ...s, unweighedSackCount: undefined }, lots, orders)[2].tappable).toBe(false);
  });
});

describe('tartısız çuval satırı', () => {
  it('parti adı / havuz + top + metraj; dokununca çuvalın partisi', () => {
    const r = { packingGroup: { id: 'g1', name: 'P-3' }, rollCount: 5, swatchCount: 0, totalQty: 187.5 };
    expect(unweighedRowMeta(r)).toBe('P-3 · 5 top · 187,5 m');
    expect(unweighedRowLot(r)).toBe('g1');
    expect(unweighedRowMeta({ ...r, packingGroup: null, rollCount: 0, swatchCount: 0 })).toBe('Havuz · 0 top');
    expect(unweighedRowLot({ packingGroup: null })).toBe('none');
  });
});
