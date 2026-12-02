// BEKÇİ — tablet parti görünümü çuval seçimi + kısmi sevk (masaüstü `SackBulkActions` /
// `PackingLotHeader` ikizi) ve çuval satırı metni.
// Negatif sonda: `lotShipPlan` seçimde boş çuvalı `sackIds`e koydu → "⭐ boş çuval" kırmızı;
// seçim varken partinin tamamını gönderdi → "⭐ yalnız seçili" kırmızı; seçimsizken eski
// "Hepsini Sevk Et" kümesine düştü → "⭐ partinin tamamına DÜŞMEZ" kırmızı.
import {
  canShipSingle,
  fmtMeters,
  lotShipPlan,
  pruneSelection,
  sackRowMetaLead,
  sackRowMetaText,
  selectAllIds,
  lotStripLines,
  lotStripLayout,
  lotStripModel,
  exportBadgeShown,
  STRIP_PRIMARY_MAX,
  STRIP_LINKS_UNITS,
  STRIP_MIN_FONT_SCALE,
  STRIP_ROW1_H,
  STRIP_ROW2_H,
} from './lotShip';

const sk = (id: string, rollCount: number, swatchCount = 0) => ({ id, rollCount, swatchCount, weightKg: null });
const sacks = [sk('a', 3), sk('b', 0), sk('c', 0, 2), sk('d', 5), sk('e', 0)];

describe('sevk tuşu — seçimsiz (2026-12-02: aktif çuval)', () => {
  const named = sacks.map((s) => ({ ...s, sackNo: `CV-${s.id}` }));
  it('⭐ aktif çuval doluysa YALNIZ o gider, tuş adını söyler', () => {
    const p = lotShipPlan(named, new Set(), 'd');
    expect(p).toEqual({ mode: 'active', label: 'Sevk Et · CV-d', disabled: false, hint: null, sackIds: ['d'] });
  });
  it('⭐ birden çok dolu çuval varken partinin tamamına DÜŞMEZ (aktif boş → pasif + neden)', () => {
    const p = lotShipPlan(named, new Set(), 'b');
    expect(p.disabled).toBe(true);
    expect(p.sackIds).toEqual([]);
    expect(p.hint).toBe('Aktif çuval boş — top okutun ya da sevk edilecekleri işaretleyin.');
  });
  it('aktif çuval yok / listede değil → pasif, işaretleme ister', () => {
    expect(lotShipPlan(named, new Set(), null)).toMatchObject({ disabled: true, sackIds: [], hint: 'Sevk edilecek çuvalları işaretleyin.' });
    expect(lotShipPlan(named, new Set(), 'zz').sackIds).toEqual([]);
  });
  it('kartelalı (topsuz) aktif çuval da doludur', () => {
    expect(lotShipPlan(named, new Set(), 'c').sackIds).toEqual(['c']);
  });
  it('dolu çuval yoksa pasif + neden', () => {
    const p = lotShipPlan([sk('b', 0)], new Set(), 'b');
    expect(p.disabled).toBe(true);
    expect(p.label).toBe('Sevk Et');
    expect(p.hint).toBe('Dolu çuval yok — sevk için çuvala top okutun.');
    expect(p.sackIds).toEqual([]);
  });
});

describe('sevk tuşu — seçimli', () => {
  it('⭐ yalnız seçili: "Sevk Et (n)" ve küme yalnız seçili dolu çuvallar', () => {
    // Aktif çuval başka olsa da seçim kazanır (bugünkü seçimli davranış aynen).
    const p = lotShipPlan(sacks, new Set(['a', 'd']), 'c');
    expect(p).toEqual({ mode: 'selected', label: 'Sevk Et (2)', disabled: false, hint: null, sackIds: ['a', 'd'] });
  });
  it('⭐ boş çuval seçilebilir ama sevke girmez; kaç tanesinin girmediği ipucunda', () => {
    const p = lotShipPlan(sacks, new Set(['a', 'b', 'e']));
    expect(p.label).toBe('Sevk Et (1)');
    expect(p.sackIds).toEqual(['a']);
    expect(p.hint).toBe('2 boş çuval sevke girmez.');
  });
  it('yalnız boş çuval seçiliyse pasif (partinin tamamına DÜŞMEZ)', () => {
    const p = lotShipPlan(sacks, new Set(['b']));
    expect(p.mode).toBe('selected');
    expect(p.disabled).toBe(true);
    expect(p.sackIds).toEqual([]);
    expect(p.hint).toBe('Boş çuval sevk edilemez — önce içine top okutun.');
  });
  it('listede olmayan id seçimi yok sayılır (sevk edilmiş çuval)', () => {
    expect(lotShipPlan(sacks, new Set(['zz'])).mode).toBe('active');
  });
});

describe('seçim yardımcıları', () => {
  it('pruneSelection: artık listede olmayanları düşürür', () => {
    expect([...pruneSelection(new Set(['a', 'x', 'd']), sacks)]).toEqual(['a', 'd']);
  });
  it('selectAllIds: görünen bütün çuvallar', () => {
    expect(selectAllIds(sacks).size).toBe(5);
  });
  it('tek çuval sevki yalnız dolu çuvalda', () => {
    expect(canShipSingle(sk('a', 1))).toBe(true);
    expect(canShipSingle(sk('c', 0, 1))).toBe(true);
    expect(canShipSingle(sk('b', 0))).toBe(false);
  });
});

describe('özet şeridi metni (seçim AYNI satırı kullanır, sayılar kırpılmaz)', () => {
  const t = { sackCount: 53, rollCount: 290, swatchCount: 0, totalQty: 10356.1, totalKg: 3264.4 };
  it('seçimsiz: parti toplamı tek satırda, kg dahil', () => {
    expect(lotStripLines(t, null)).toEqual({ primary: '53 çuval · 290 top · 10.356,1 m · 3.264,4 kg', kartela: null });
  });
  it('⭐ seçim varken AYNI satır seçimin toplamına döner', () => {
    const l = lotStripLines(t, { sackCount: 3, totalQty: 612.4, totalKg: 172 });
    expect(l).toEqual({ primary: '3 seçili · 612,4 m · 172 kg', kartela: null });
  });
  it('kartela sayısı toplamdan (seçimden bağımsız); tartısız "tartılmadı"', () => {
    const l = lotStripLines({ ...t, swatchCount: 4, totalKg: null }, null);
    expect(l.primary).toBe('53 çuval · 290 top · 10.356,1 m · tartılmadı');
    expect(l.kartela).toBe('4 kartela');
    expect(lotStripLines({ ...t, swatchCount: 4 }, { sackCount: 1, totalQty: 5, totalKg: null }).kartela).toBe('4 kartela');
  });
  it('⭐ dar ekran: en uzun gerçekçi metin tavanın altında; seçim + bağlantılar en küçük ölçekle sığar', () => {
    const uzun = lotStripLines({ sackCount: 999, rollCount: 9999, swatchCount: 99, totalQty: 99999.9, totalKg: 9999.9 }, null);
    expect(uzun.primary).toBe('999 çuval · 9999 top · 99.999,9 m · 9.999,9 kg');
    expect(uzun.primary.length).toBeLessThanOrEqual(STRIP_PRIMARY_MAX);
    const sel = lotStripLines(t, { sackCount: 999, totalQty: 99999.9, totalKg: 9999.9 });
    expect((sel.primary.length + STRIP_LINKS_UNITS) * STRIP_MIN_FONT_SCALE).toBeLessThanOrEqual(STRIP_PRIMARY_MAX);
  });
});

// Negatif sonda koşuldu: `lotStripModel` yerleşimi SEÇİM metninden kurunca "⭐ seçim yüksekliği değiştirmez"
// kırmızı; `exportBadgeShown` yurtiçinde de true dönünce "⭐ yurtiçi" kırmızı.
describe('özet şeridi yerleşimi — sabit yükseklik, olabildiğince tek satır', () => {
  const t = { sackCount: 1, rollCount: 9, swatchCount: 0, totalQty: 368.3, totalKg: null };
  const oneRowH = 2 + STRIP_ROW1_H;
  it('⭐ ek yokken tek satır', () => {
    const lay = lotStripLayout(lotStripLines(t, null).primary, { kartela: null, exportBadge: false });
    expect(lay).toEqual({ rows: 1, kartelaRow: null, badgeRow: null, height: oneRowH });
  });
  it('⭐ yurtiçi: rozet yok (yerleşime yalnız yurtdışı girer)', () => {
    expect(exportBadgeShown('DOMESTIC')).toBe(false);
    expect(exportBadgeShown(null)).toBe(false);
    expect(exportBadgeShown(undefined)).toBe(false);
    expect(exportBadgeShown('EXPORT')).toBe(true);
  });
  it('yurtdışı rozeti sığmıyorsa 2. satıra iner (toplamlar kırpılmaz)', () => {
    const lay = lotStripLayout(lotStripLines(t, null).primary, { kartela: null, exportBadge: true });
    expect(lay.badgeRow).toBe(2);
    expect(lay.rows).toBe(2);
    expect(lay.height).toBe(oneRowH + STRIP_ROW2_H);
  });
  it('kısa toplamda rozet 1. satırda, yanında; ikisi birden sığmazsa sonraki (rozet) 2. satıra iner', () => {
    expect(lotStripLayout('1 çuval · 0 top', { kartela: null, exportBadge: true })).toEqual({ rows: 1, kartelaRow: null, badgeRow: 1, height: oneRowH });
    expect(lotStripLayout('1 çuval · 0 top', { kartela: '2 kartela', exportBadge: true })).toEqual({ rows: 2, kartelaRow: 1, badgeRow: 2, height: oneRowH + STRIP_ROW2_H });
  });
  it('kartela sığıyorsa 1. satırda (tek satır kalır)', () => {
    const lay = lotStripLayout(lotStripLines({ ...t, totalKg: 5 }, null).primary, { kartela: '2 kartela', exportBadge: false });
    expect(lay).toEqual({ rows: 1, kartelaRow: 1, badgeRow: null, height: oneRowH });
  });
  it('⭐ seçim yüksekliği değiştirmez: yerleşim yalnız SEÇİMSİZ toplamdan (kısa seçim metni rozeti 1. satıra çekemez)', () => {
    const big = { sackCount: 53, rollCount: 290, swatchCount: 3, totalQty: 10356.1, totalKg: 3264.4 };
    const none = lotStripModel(big, null, 'EXPORT');
    const sel = lotStripModel(big, { sackCount: 1, totalQty: 5, totalKg: 2 }, 'EXPORT');
    expect(sel.lines.primary).toBe('1 seçili · 5 m · 2 kg');
    expect(sel.layout).toEqual(none.layout);
    expect(none.layout.rows).toBe(2);
    // Yurtiçinde aynı parti: rozet yok, kartela da sığmıyor → yine iki satır, ama seçimle değişmez.
    expect(lotStripModel(big, { sackCount: 1, totalQty: 5, totalKg: 2 }, 'DOMESTIC').layout).toEqual(lotStripModel(big, null, 'DOMESTIC').layout);
  });
});

describe('çuval satırı metni', () => {
  it('⭐ "5 top · 187,5 m · 65,6 kg"', () => {
    expect(sackRowMetaText({ rollCount: 5, swatchCount: 0, totalQty: 187.5, weightKg: 65.6 })).toBe('5 top · 187,5 m · 65,6 kg');
  });
  it('kartela + tartısız', () => {
    expect(sackRowMetaText({ rollCount: 2, swatchCount: 1, totalQty: 80, weightKg: null })).toBe('2 top · 1 kartela · 80 m · tartılmadı');
  });
  it('topsuz çuvalda metraj yazılmaz', () => {
    expect(sackRowMetaLead({ rollCount: 0, swatchCount: 2, totalQty: 0, weightKg: null })).toBe('0 top · 2 kartela');
  });
  it('metraj en çok 1 ondalık, binlik ayraçlı', () => {
    expect(fmtMeters(1234.56)).toBe('1.234,6 m');
  });
});
