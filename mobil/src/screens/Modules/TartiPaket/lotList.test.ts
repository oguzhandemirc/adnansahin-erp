// BEKÇİ — tablet parti listesi: arama (masaüstü `packingLotList` ikizi), arama kutusu eşiği ve
// üst özet sütunları (2026-12-02 kullanıcı kararı: tek sıra, en çok 4 sütun, metraj/kg/tartısız yok).
// Negatif sonda koşuldu: `filterLots` kodu aramadı → "⭐ kodla bulunur" kırmızı; `lotSummaryColumns`
// "Kalem"i eşitken de ekledi → "⭐ kalem yalnız farklıysa" kırmızı; eşik `> 6` yazıldı → "⭐ 6+ partide" kırmızı.
import { LOT_SEARCH_MIN, filterLots, lotSummaryColumns, showLotSearch } from './lotList';

const L = (name: string, over: Partial<{ code: string; note: string | null }> = {}) => ({
  name,
  code: `PRT-2612-${name}`,
  note: null as string | null,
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

describe('arama kutusu eşiği', () => {
  it('⭐ 6+ partide görünür, azında çizilmez', () => {
    expect(LOT_SEARCH_MIN).toBe(6);
    expect(showLotSearch(5, '')).toBe(false);
    expect(showLotSearch(6, '')).toBe(true);
    expect(showLotSearch(0, '')).toBe(false);
  });
  it('yazılmış arama varken kutu kaybolmaz (silinebilsin)', () => {
    expect(showLotSearch(2, 'P-')).toBe(true);
    expect(showLotSearch(2, '   ')).toBe(false);
  });
});

describe('üst özet sütunları', () => {
  const s = { ungrouped: { sackCount: 2, rollCount: 6, totalQty: 250.5, weightKg: 40 }, openLotCount: 3 };
  const lots = [{ sackCount: 5 }, { sackCount: 0 }];
  const ord = (...open: number[]) => ({ lines: open.map((openQty) => ({ openQty })) });
  const view = (c: ReturnType<typeof lotSummaryColumns>) => c.map((x) => [x.label, x.value]);

  it('⭐ kalem yalnız sipariş sayısından FARKLIYSA (4 sütun)', () => {
    const c = lotSummaryColumns(s, lots, [ord(120.5, 0, 30), ord(80)] as never);
    expect(view(c)).toEqual([
      ['Açık parti', '3'],
      ['Çuval', '7'],
      ['Sipariş', '2'],
      ['Kalem', '3'],
    ]);
  });
  it('⭐ kalem = sipariş → "Kalem" sütunu YOK (3 sütun)', () => {
    const c = lotSummaryColumns(s, lots, [ord(10), ord(20, 0)] as never);
    expect(c.map((x) => x.key)).toEqual(['lots', 'sacks', 'orders']);
  });
  it('sıfırlar: sipariş yok → 3 sütun, değerler 0', () => {
    const c = lotSummaryColumns({ ...s, ungrouped: { ...s.ungrouped, sackCount: 0 }, openLotCount: 0 }, [], []);
    expect(view(c)).toEqual([
      ['Açık parti', '0'],
      ['Çuval', '0'],
      ['Sipariş', '0'],
    ]);
  });
  it('veri gelmediyse "…" ve kalem sütunu çizilmez', () => {
    expect(view(lotSummaryColumns(undefined, undefined, undefined))).toEqual([
      ['Açık parti', '…'],
      ['Çuval', '…'],
      ['Sipariş', '…'],
    ]);
  });
});
